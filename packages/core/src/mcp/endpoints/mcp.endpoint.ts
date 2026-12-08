import { createMcpHandler } from "@modelcontextprotocol/server";
import { Hono } from "hono";
import { linkOrigin } from "../../auth/link-origin.ts";
import type { LocalApi } from "../../cms/api/local-api.ts";
import { outerScope } from "../../cms/runtime/operation-context.ts";
import type { Caller, Core } from "../../cms/runtime/types.ts";
import { ForbiddenError } from "../../errors.ts";
import { errorReply } from "../../http/errors.ts";
import type { Env } from "../../http/middleware/types.ts";
import type { SchemaFor } from "../../schema/config/schema-json.ts";
import { contentServer } from "../content-server.ts";
import { canCallTool, canUseAgentTools, type McpOptions } from "../tool-access.ts";
import { contentTools } from "../tools/content-tools.ts";
import type { McpTool, ToolContext } from "../tools/types.ts";
import { uploadTools } from "../tools/upload.tools.ts";
import { uploadSteps, type UploadSteps } from "../upload-steps.ts";

/** What the route hands to the SDK's factory for one request. */
type McpCall = {
  cms: LocalApi;
  visitor: Caller;
  request: Request;
  tools: McpTool[];
  uploads?: UploadSteps;
};

/**
 * `/mcp`: the tools for AI agents, on the local API of the request's user. It MUST mount behind `session` and
 * `apiKeyReach()`, and reads no credential itself. Each request gets its own server, so callers share nothing.
 * A thrown error answers as a tool error with the body of the HTTP API. With a media library it also lists the
 * upload tools, on the upload steps of the request's user. Each user gets the tools `mcp.roles` gives their role.
 * @returns The route. The SDK answers `GET` and `DELETE` with 405.
 * @throws {ForbiddenError} 403 for a role without any tool.
 */
export function mcpEndpoint(core: Core, options: McpOptions, schemaFor: SchemaFor) {
  const siteTools = core.media ? [...contentTools, ...uploadTools] : contentTools;
  const handler = createMcpHandler(({ authInfo }) => {
    const { cms, visitor, request, tools, uploads } = authInfo!.extra as McpCall;
    const context: ToolContext = {
      cms,
      schema: core.schema,
      localization: core.localization,
      populate: core.populate,
      schemaJson: () => schemaFor(visitor),
      uploads,
    };
    const errorBody = async (error: unknown) => (await errorReply(core, error, request)).body;
    return contentServer(tools, context, errorBody);
  });

  return new Hono<Env>().all("/mcp", async (c) => {
    const { role } = c.var.user;
    if (!canUseAgentTools(options, role)) throw new ForbiddenError(403);

    const scope = outerScope({ user: c.var.user });
    const call: McpCall = {
      cms: c.var.cms,
      visitor: { user: c.var.user, perspective: c.var.perspective },
      request: c.req.raw,
      tools: siteTools.filter((tool) => canCallTool(options, role, tool.name)),
      uploads: core.media && uploadSteps(core, scope, await linkOrigin(core, c.req.url)),
    };
    return handler.fetch(c.req.raw, {
      authInfo: { token: "", clientId: c.var.user.id, scopes: [], extra: call },
    });
  });
}
