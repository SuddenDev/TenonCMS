# mcp

The MCP endpoint `/mcp`: tools that let an AI agent read and write content as the signed-in user. Each tool calls the caller's scoped local API, so validation, hooks and access rules are the same as for every other entry point. Finding the caller is [auth](../auth/README.md)'s job (`caller()`, `session`); what the caller MAY do is [access](../access/README.md)'s. This module owns the tool set, the instructions agents read in the handshake and the route that hands one request to the MCP SDK. `mcp: false` turns the route off.

## Follow a tool call

`POST /mcp` with `tools/call` flows through:

`endpoints/mcp.endpoint.ts` → the SDK's `createMcpHandler()` → `content-server.ts` → a tool in `tools/*.tools.ts` → `tools/targets.ts` and `tools/inputs.ts` → scoped local API

[http/app.ts](../http/app.ts) mounts the route with the protected routes, behind `session` and `apiKeyReach()`, so a request without a session answers 401 and an API key answers 403. The endpoint reads no credential itself. It hands the request's `cms`, caller and request to the SDK as `authInfo.extra`. The SDK's factory builds a new server for each request, so callers share nothing. `contentServer()` registers each tool of `contentTools` on that server, bound to a `ToolContext`: the caller's `cms`, the schema, the read limits and the caller's `/schema` JSON. A tool sees no request and no headers. zod checks the input shape; the SDK answers a wrong shape with a tool error of its own text. The tool checks the collection or global name first (`collectionEntry()`, `globalEntry()`), so an unknown name answers 404 with a hint to `get_schema`. A read parses `select`, `populate` and `depth` with `readOptions()` of the read endpoints; without `populate` and `depth` it reads at depth 0, so a relation is its id, the shape a write takes. A thrown error becomes a tool error whose text is the body the HTTP API sends: `errorReply()` in [http/errors.ts](../http/errors.ts). An unexpected error reaches `afterError`. Responses answer `no-store`.

With a media library, the endpoint also lists `uploadTools` and sets `ToolContext.uploads` to the caller's `uploadSteps()`. `create_upload` returns one URL per part, which the agent's shell sends with `curl -T`; `complete_upload` assembles the file. Both run the upload operations of [media](../media/README.md) with the caller's scope, so the right to upload, the file checks and the hooks are the same as in the admin. The part URLs start at `linkOrigin()` and carry a signature, so the agent needs no credential in its shell. Without a media library the tools are not listed.

The caller is a session or an [agent token](../agent-tokens/README.md), which `caller()` accepts on this path only.

A new tool goes into `tools/content-tools.ts`. It MUST work only through its `ToolContext`.

## Files

| Path                        | What it does                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `instructions.ts`           | `MCP_INSTRUCTIONS`: what every agent reads in the handshake.                                                                         |
| `content-server.ts`         | `contentServer()`: the `McpServer` of one request, with the instructions and the tools. Turns a thrown error into a tool error.      |
| `endpoints/mcp.endpoint.ts` | `mcpEndpoint()`: the `/mcp` route and the SDK's handler. The SDK answers `GET` and `DELETE` with 405.                                |
| `tools/types.ts`            | `ToolContext`, `McpTool` and `defineTool()`, which types `run()`'s input from the zod object.                                        |
| `upload-steps.ts`           | `uploadSteps()`: `create` and `complete` of one caller, on the media module's upload operations.                                     |
| `tools/upload.tools.ts`     | `create_upload`, `complete_upload` and `uploadTools`.                                                                                |
| `tools/content-tools.ts`    | `contentTools`: every tool of `/mcp` that needs no media library.                                                                    |
| `tools/targets.ts`          | `collectionEntry()`, `globalEntry()` and `missingDocument()`: 404 errors with messages for an agent.                                 |
| `tools/inputs.ts`           | The shared inputs (`readInput`, `dataInput`, `writeInput`), `readsOf()` and `apiOf()`, which switches to drafts.                     |
| `tools/schema.tool.ts`      | `get_schema`: the caller's `/schema` JSON without the parts only the admin reads.                                                    |
| `tools/document.tools.ts`   | `find_documents`, `get_document`, `create_document`, `update_document`, `publish_document`, `unpublish_document`, `delete_document`. |
| `tools/global.tools.ts`     | `get_global`, `set_global`, `publish_global`, `unpublish_global`.                                                                    |

A read tool sets `readOnlyHint: true`, `create_document` and the upload tools set `destructiveHint: false`, every other write keeps the protocol's default, destructive. `update_document` and `set_global` change only the top-level fields they receive. Tests are in `tests/mcp.test.ts` and, on workerd, `tests/mcp.workerd.test.ts`.
