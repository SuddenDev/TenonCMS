# mcp

The MCP endpoint `/mcp`: tools that let an AI agent read and write content as the signed-in user. Each tool calls the caller's scoped local API, so validation, hooks and access rules are the same as for every other entry point. Finding the caller is [auth](../auth/README.md)'s job (`caller()`, `session`); what the caller MAY do is [access](../access/README.md)'s. This module owns the tool set, the instructions agents read in the handshake and the route that hands one request to the MCP SDK. `mcp: false` turns the route off.

## Follow a tool call

`POST /mcp` with `tools/call` flows through:

`endpoints/mcp.endpoint.ts` → the SDK's `createMcpHandler()` → `content-server.ts` → a tool in `tools/*.tools.ts` → `tools/targets.ts` and `tools/inputs.ts` → scoped local API

[http/app.ts](../http/app.ts) mounts the route with the protected routes, behind `session` and `apiKeyReach()`, so a request without a session answers 401 and an API key answers 403. The endpoint reads no credential itself. It hands the request's `cms`, caller and request to the SDK as `authInfo.extra`. The SDK's factory builds a new server for each request, so callers share nothing. `contentServer()` registers each tool of `contentTools` on that server, bound to a `ToolContext`: the caller's `cms`, the schema, the read limits and the caller's `/schema` JSON. A tool sees no request and no headers. zod checks the input shape; the SDK answers a wrong shape with a tool error of its own text. The tool checks the collection or global name first (`requireCollection()`, `requireGlobal()`), so an unknown name answers 404 with a hint to `get_schema`. A read parses `select`, `populate` and `depth` with `readOptions()` of the read endpoints; without `populate` and `depth` it reads at depth 0, so a relation is its id, the shape a write takes. A thrown error becomes a tool error whose text is the body the HTTP API sends: `errorReply()` in [http/errors.ts](../http/errors.ts). An unexpected error reaches `afterError`. Responses answer `no-store`.

With a media library, the endpoint also lists `uploadTools` and sets `ToolContext.uploads` to the caller's `uploadSteps()`. `create_upload` returns one URL per part, which the agent's shell sends with `curl -i -T`; `complete_upload` takes the ETag of each part and assembles the file. The tools ask for the ETags on every storage, because only `local()` completes without them. Both run the upload operations of [media](../media/README.md) with the caller's scope, so the right to upload, the file checks and the hooks are the same as in the admin. The part URLs start at `linkOrigin()` and carry a signature, so the agent needs no credential in its shell. Without a media library the tools are not listed.

`upload_from_url` is for an agent without a shell that reaches the site, like ChatGPT. The site fetches the file: `uploadSteps().fromUrl()` runs `withRemoteFile()` and hands the file to the media module's `upload()`, with the caller's scope. The caller picks the URL, so `withRemoteFile()` owns the fetch rules: every request, the first and each of at most three redirects, goes through `publicFetch()` of [auth](../auth/README.md), the body is counted while it streams and fails past its `Content-Length` or past `maxSize`, the call ends after 30 seconds, and a failed fetch answers its status and never its body. A body with a length streams into the upload. One without is held in memory first, because an upload needs its size. The tool takes `url` or `file`, the object ChatGPT passes for a file of the chat, and lists `file` in `_meta["openai/fileParams"]`. ChatGPT checks the shape of that schema: four properties, `download_url` and `file_id` required.

The caller is a session (a cookie, or the bearer session of `tenon login`), an [agent token](../agent-tokens/README.md) or an OAuth access token of an agent the user approved ([connected-agents](../connected-agents/README.md)). `caller()` accepts the last two on this path only. A `401` carries `WWW-Authenticate` with the protected resource document, so an agent can start the sign-in by URL.

`mcp.roles` limits the tools by role. `tool-access.ts` owns the decision: `canCallTool()` for one tool, `canUseAgentTools()` for the endpoint as a whole, `checkMcpOptions()` for the option at startup. The endpoint answers `403` to a role without any tool and gives the SDK only the tools of the caller's role, so `tools/list` hides the others and a call of one answers as an unknown tool. The same check keeps such a role from creating an agent token (`createAgentToken()`) and removes `mcp` from its `/schema` (`withPermissions()`), so the admin hides the Agents tab and the consent page. The role is read at each request.

A new tool goes into `tools/content-tools.ts`, and its name into `MCP_TOOL_NAMES`. It MUST work only through its `ToolContext`.

## Files

| Path                        | What it does                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `instructions.ts`           | `MCP_INSTRUCTIONS`: what every agent reads in the handshake.                                                                         |
| `content-server.ts`         | `contentServer()`: the `McpServer` of one request, with the instructions and the tools. Turns a thrown error into a tool error.      |
| `endpoints/mcp.endpoint.ts` | `mcpEndpoint()`: the `/mcp` route and the SDK's handler. The SDK answers `GET` and `DELETE` with 405.                                |
| `tools/types.ts`            | `ToolContext`, `McpTool` and `defineTool()`, which types `run()`'s input from the zod object.                                        |
| `tool-access.ts`            | `MCP_TOOL_NAMES`, `McpOptions`, `canCallTool()`, `canUseAgentTools()` and `checkMcpOptions()`: the tools of each role.               |
| `upload-steps.ts`           | `uploadSteps()`: `create`, `complete` and `fromUrl` of one caller, on the media module's upload operations.                          |
| `remote-file.ts`            | `withRemoteFile()`: fetches a file a caller named, under the fetch rules, and hands it to a callback.                                |
| `tools/upload.tools.ts`     | `create_upload`, `complete_upload`, `upload_from_url` and `uploadTools`.                                                             |
| `tools/content-tools.ts`    | `contentTools`: every tool of `/mcp` that needs no media library.                                                                    |
| `tools/targets.ts`          | `requireCollection()`, `requireGlobal()` and `missingDocument()`: 404 errors with messages for an agent.                             |
| `tools/inputs.ts`           | The shared inputs (`readInput`, `dataInput`, `writeInput`), `readsOf()` and `apiOf()`, which switches to drafts.                     |
| `tools/schema.tool.ts`      | `get_schema`: the caller's `/schema` JSON without the parts only the admin reads.                                                    |
| `tools/document.tools.ts`   | `find_documents`, `get_document`, `create_document`, `update_document`, `publish_document`, `unpublish_document`, `delete_document`. |
| `tools/global.tools.ts`     | `get_global`, `set_global`, `publish_global`, `unpublish_global`.                                                                    |

A read tool sets `readOnlyHint: true`, `create_document` and the upload tools set `destructiveHint: false`, every other write keeps the protocol's default, destructive. `upload_from_url` also sets `openWorldHint: true`. `update_document` and `set_global` change only the top-level fields they receive. The document reads, `create_document`, `update_document` and `publish_document` return the document with its `permalink`, so an agent does not guess the address of a page: the reads ask for it, the writes add it with `permalinkUrl()`. Tests are in `tests/mcp.test.ts` and, on workerd, `tests/mcp.workerd.test.ts`.
