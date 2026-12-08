/** A failure whose message tells the agent what to do. */
export class BridgeError extends Error {}

export type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
export type Tool = { name: string; inputSchema: { type: "object" } & Record<string, unknown> };

/** The site's side of the bridge. */
export type Remote = {
  /** Resolves once the site's MCP endpoint has answered. */
  connect(): Promise<void>;
  listTools(): Promise<Tool[]>;
  callTool(name: string, args: Record<string, unknown> | undefined): Promise<ToolResult>;
};

/** What the bridge answers to `tools/list` and `tools/call`. */
export type Bridge = ReturnType<typeof bridge>;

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
 * What the bridge answers to `tools/list` and `tools/call`: the site's tools, plus `upload_media` when the site lists
 * `create_upload`.
 * `call` never throws: a failure returns as a tool error, so the model reads what to do.
 */
export function bridge(remote: Remote, upload: (input: unknown) => Promise<unknown>) {
  return {
    async list() {
      const tools = await remote.listTools();
      const uploads = tools.some((tool) => tool.name === "create_upload");
      return { tools: uploads ? [...tools, UPLOAD_MEDIA] : tools };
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
