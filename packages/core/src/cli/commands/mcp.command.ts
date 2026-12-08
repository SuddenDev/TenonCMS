import {
  ProtocolError,
  ProtocolErrorCode,
  Server,
  type Transport,
} from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { MCP_INSTRUCTIONS } from "../../mcp/instructions.ts";
import { type Bridge, bridge, failureMessage } from "../mcp/bridge.ts";
import { siteFetch, siteRemote } from "../mcp/site-remote.ts";
import { uploader } from "../mcp/upload-media.ts";
import type { TargetFlags } from "../target.ts";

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
