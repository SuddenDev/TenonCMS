import { readFile, realpath, stat } from "node:fs/promises";
import { basename, extname, resolve, sep } from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
  ProtocolError,
  ProtocolErrorCode,
  Server,
  type Transport,
} from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { MCP_PATH } from "../../client/constants.ts";
import { createClient } from "../../client/index.ts";
import { MCP_INSTRUCTIONS } from "../../mcp/instructions.ts";
import { type Credential, readCredential } from "../credentials.ts";
import { originFetch, type TargetFlags } from "../target.ts";

/** A failure whose message tells the agent what to do. */
export class BridgeError extends Error {}

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
type Tool = { name: string; inputSchema: { type: "object" } & Record<string, unknown> };

/** The site's side of the bridge. */
export type Remote = {
  /** Resolves once the site's MCP endpoint has answered. */
  connect(): Promise<void>;
  listTools(): Promise<Tool[]>;
  callTool(name: string, args: Record<string, unknown> | undefined): Promise<ToolResult>;
};

/** What the bridge answers to `tools/list` and `tools/call`. */
export type Bridge = ReturnType<typeof bridge>;

/**
 * `tenon mcp`: an MCP server on stdio that passes an agent's tool calls to the instance at `--url`, with the
 * session of `tenon login`. It adds `upload_media`, which reads a file here. stdout carries the protocol, so
 * nothing else MUST print there.
 * @returns When the agent closes stdin.
 * @throws Without a URL.
 */
export async function mcpCommand(flags: TargetFlags) {
  const url = flags.url ?? process.env.TENON_URL;
  if (!url) throw new Error("tenon mcp needs --url or TENON_URL, like --url http://localhost:4321");
  const origin = new URL(url).origin;
  const fetchFn = siteFetch(origin);

  serveBridge(bridge(siteRemote(origin, fetchFn), uploader(origin, fetchFn)));
  await new Promise((done) => process.stdin.once("close", done));
}

/**
 * Serves `bridge` as an MCP server on `transport`, by default stdio. The handshake and its instructions need no
 * site, so an agent connects while the site is down.
 */
export function serveBridge({ list, call }: Bridge, transport?: Transport) {
  return serveStdio(
    () => {
      const server = new Server(
        { name: "tenon", version: "1.0.0" },
        { capabilities: { tools: {} }, instructions: MCP_INSTRUCTIONS },
      );
      server.setRequestHandler("tools/list", async () => {
        try {
          return await list();
        } catch (error) {
          // An agent host shows a failed list to the user, not to the model.
          const message = failureMessage(error);
          process.stderr.write(`${message}\n`);
          throw new ProtocolError(ProtocolErrorCode.InternalError, message);
        }
      });
      server.setRequestHandler("tools/call", ({ params }) => call(params.name, params.arguments));
      return server;
    },
    { transport },
  );
}

const notSignedIn = (origin: string) =>
  `Not signed in to ${origin}. Run \`npx tenon login ${origin}\` and approve it in the browser, then try again.`;

/**
 * A `fetch` for the instance at `origin`, signed with the session that `credential()` returns at that moment, so a
 * `tenon login` during a session counts.
 * @throws {BridgeError} Without a session, for a 401 or 403 of the site, for a 404 of the MCP endpoint and when the
 * site cannot be reached.
 */
export function siteFetch(
  origin: string,
  fetchFn: typeof fetch = fetch,
  credential: () => Promise<Credential | undefined> = () => readCredential(origin),
): typeof fetch {
  const signed = originFetch(
    origin,
    async () => {
      const session = await credential();
      if (!session) throw new BridgeError(notSignedIn(origin));
      return { token: session.token };
    },
    fetchFn,
  );

  return async (input, init) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const res = await signed(input, init).catch((error: unknown) => {
      if (error instanceof BridgeError) throw error;
      throw new BridgeError(`Cannot reach ${origin}. Start the dev server or fix --url.`, {
        cause: error,
      });
    });
    if (url.origin !== origin) return res;

    if (res.status === 401) throw new BridgeError(notSignedIn(origin));
    if (res.status === 404 && url.pathname === MCP_PATH)
      throw new BridgeError(
        `${origin} has no MCP endpoint: it sets \`mcp: false\` or runs an older tenoncms.`,
      );
    if (res.status === 403) {
      const body = (await res
        .clone()
        .json()
        .catch(() => null)) as { message?: string } | null;
      throw new BridgeError(body?.message ?? "Forbidden");
    }
    return res;
  };
}

/**
 * The MCP client of the instance at `origin`. It connects on the first call. A failed call drops the connection,
 * so the next one connects again.
 */
export function siteRemote(origin: string, fetchFn: typeof fetch): Remote {
  let connected: Promise<Client> | undefined;
  const open = async () => {
    const client = new Client({ name: "tenon-cli", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(MCP_PATH, origin), { fetch: fetchFn }),
    );
    return client;
  };
  const run = async <R>(fn: (client: Client) => Promise<R>) => {
    try {
      return await fn(await (connected ??= open()));
    } catch (error) {
      connected = undefined;
      throw error;
    }
  };

  return {
    connect: () => run(async () => {}),
    listTools: () => run(async (client) => (await client.listTools()).tools as Tool[]),
    callTool: (name, args) =>
      run((client) => client.callTool({ name, arguments: args }) as Promise<ToolResult>),
  };
}

const UPLOAD_MEDIA: Tool & { description: string; annotations: object } = {
  name: "upload_media",
  description:
    "Uploads a file from this project's folder to the media library and returns the media document. Put its id into an image or file field. For a file outside the project folder, call create_upload.",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "The file, relative to the project folder." },
      alt: { type: "string", description: "The alt text of an image." },
      folder: { type: "string", description: "The folder in the media library." },
      mimeType: { type: "string", description: "The type, when the extension does not tell." },
    },
    required: ["path"],
  },
  annotations: { readOnlyHint: false, destructiveHint: false },
};

/**
 * What the bridge answers to `tools/list` and `tools/call`: the site's tools plus `upload_media`.
 * `call` never throws: a failure returns as a tool error, so the model reads what to do.
 */
export function bridge(remote: Remote, upload: (input: unknown) => Promise<unknown>) {
  return {
    async list() {
      return { tools: [...(await remote.listTools()), UPLOAD_MEDIA] };
    },
    async call(name: string, args: Record<string, unknown> | undefined): Promise<ToolResult> {
      try {
        if (name !== UPLOAD_MEDIA.name) return await remote.callTool(name, args);
        // With `mcp: false`, the upload MUST fail like every other tool.
        await remote.connect();
        return { content: [{ type: "text", text: JSON.stringify(await upload(args)) }] };
      } catch (error) {
        return { content: [{ type: "text", text: failureMessage(error) }], isError: true };
      }
    },
  };
}

/** The message of the `BridgeError` in the error's chain of causes, else the error's own. */
export function failureMessage(error: unknown): string {
  for (let e: unknown = error; e instanceof Error; e = e.cause)
    if (e instanceof BridgeError) return e.message;
  return error instanceof Error ? error.message : String(error);
}

// ponytail: the common web types. An agent passes mimeType for any other file.
const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
};

const uploadInput = z.object({
  path: z.string(),
  alt: z.string().optional(),
  folder: z.string().optional(),
  mimeType: z.string().optional(),
});

/**
 * The real path of an upload. It MUST lie inside `cwd`, symlinks followed, so an agent cannot read other files of
 * the machine through the bridge. A path outside is refused before the disk is read, so an agent cannot probe
 * which files exist there.
 * @throws {BridgeError} For a missing file, a folder and a path outside `cwd`.
 */
export async function resolveUpload(cwd: string, path: string): Promise<string> {
  const root = await realpath(cwd);
  const outside = (file: string) => !file.startsWith(root + sep);
  const refused = () =>
    new BridgeError(
      `Refused: ${path} is outside the project folder. Call create_upload and send the file with curl.`,
    );

  if (outside(resolve(root, path))) throw refused();
  const file = await realpath(resolve(root, path)).catch(() => {
    throw new BridgeError(`No file at ${path}.`);
  });
  if (outside(file)) throw refused();
  if (!(await stat(file)).isFile()) throw new BridgeError(`${path} is not a file.`);
  return file;
}

/**
 * `upload_media`: sends a file of `cwd` through the instance's upload routes and sets its alt text.
 * @returns A function that resolves to the media document.
 */
export function uploader(origin: string, fetchFn: typeof fetch, cwd = process.cwd()) {
  const client = createClient({ baseUrl: origin, fetch: fetchFn });

  return async (input: unknown) => {
    const { path, alt, folder, mimeType } = uploadInput.parse(input);
    const file = await resolveUpload(cwd, path);
    const type = mimeType ?? TYPES[extname(file).toLowerCase()];
    if (!type) throw new BridgeError(`Unknown file type of ${path}. Pass mimeType.`);

    const blob = new File([await readFile(file)], basename(file), { type });
    const media = await client.media.upload(blob, { folder });
    return alt ? client.media.update(media.id, { alt }) : media;
  };
}
