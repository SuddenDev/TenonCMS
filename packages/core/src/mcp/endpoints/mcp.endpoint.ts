import { createMcpHandler } from "@modelcontextprotocol/server";
import { Hono } from "hono";
import type { LocalApi } from "../../cms/api/local-api.ts";
import { linkOrigin } from "../../auth/link-origin.ts";
import { outerScope } from "../../cms/runtime/operation-context.ts";
import type { Caller, Core } from "../../cms/runtime/types.ts";
import { errorReply } from "../../http/errors.ts";
import type { Env } from "../../http/middleware/types.ts";
import { contentServer } from "../content-server.ts";
import type { SchemaFor } from "../../schema/config/schema-json.ts";
import { contentTools } from "../tools/content-tools.ts";
import { uploadTools } from "../tools/upload.tools.ts";
import { uploadSteps, type UploadSteps } from "../upload-steps.ts";

/** What the route hands to the SDK's factory for one request. */
type McpCall = { cms: LocalApi; visitor: Caller; request: Request; uploads?: UploadSteps };

/**
 * `/mcp`: the tools for AI agents, on the local API of the request's user. It MUST mount behind `session` and
 * `apiKeyReach()`, and reads no credential itself. Each request gets its own server, so callers share nothing.
 * A thrown error answers as a tool error with the body of the HTTP API. With a media library it also lists the
 * upload tools, on the upload steps of the request's user.
 * @returns The route. The SDK answers `GET` and `DELETE` with 405.
 */
export function mcpEndpoint(core: Core, schemaFor: SchemaFor) {
  const tools = core.media ? [...contentTools, ...uploadTools] : contentTools;
  const handler = createMcpHandler(({ authInfo }) => {
    const { cms, visitor, request, uploads } = authInfo!.extra as McpCall;
    return contentServer(
      tools,
      {
        cms,
        schema: core.schema,
        localization: core.localization,
        populate: core.populate,
        schemaJson: () => schemaFor(visitor),
        uploads,
      },
      async (error) => (await errorReply(core, error, request)).body,
    );
  });

  return new Hono<Env>().all("/mcp", async (c) => {
    const scope = outerScope({ user: c.var.user });
    const call: McpCall = {
      cms: c.var.cms,
      visitor: { user: c.var.user, perspective: c.var.perspective },
      request: c.req.raw,
      uploads: core.media && uploadSteps(core, scope, await linkOrigin(core, c.req.url)),
    };
    return handler.fetch(c.req.raw, {
      authInfo: { token: "", clientId: c.var.user.id, scopes: [], extra: call },
    });
  });
}
