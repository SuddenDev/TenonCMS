import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { MCP_PATH } from "../../client/constants.ts";
import { type Credential, readCredential } from "../credentials.ts";
import { originFetch } from "../target.ts";
import { BridgeError, type Remote, type Tool, type ToolResult } from "./bridge.ts";

const notSignedIn = (origin: string) =>
  `Not signed in to ${origin}. Run \`npx tenon login ${origin}\` and approve it in the browser, then try again.`;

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
        `${origin} has no MCP endpoint. Set \`mcp: true\` in tenon.config.ts, or update tenoncms.`,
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
