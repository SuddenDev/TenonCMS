import { McpServer } from "@modelcontextprotocol/server";
import { MCP_INSTRUCTIONS } from "./instructions.ts";
import type { McpTool, ToolContext } from "./tools/types.ts";

// The version of the tool set, not of the package.
const SERVER = { name: "tenoncms", version: "1.0.0" };

const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value ?? null) }],
});

/**
 * Builds the MCP server of one request: the instructions and each tool, bound to the caller's context.
 * A tool that throws answers with a tool error that holds the body `errorBody` returns, so the agent can fix its input.
 * @returns A server that MUST serve one request only.
 */
export function contentServer(
  tools: readonly McpTool[],
  context: ToolContext,
  errorBody: (error: unknown) => Promise<unknown>,
): McpServer {
  const server = new McpServer(SERVER, { instructions: MCP_INSTRUCTIONS });
  for (const tool of tools)
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.input,
        annotations: tool.annotations,
        _meta: tool.meta,
      },
      async (input) => {
        try {
          return text(await tool.run(context, input));
        } catch (error) {
          return { ...text(await errorBody(error)), isError: true };
        }
      },
    );
  return server;
}
