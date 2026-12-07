import { Hono } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import type { Env } from "../../http/middleware/types.ts";
import { parseBody } from "../../http/parse-body.ts";
import { createAgentToken } from "../operations/create-agent-token.operation.ts";
import { listAgentTokens } from "../operations/list-agent-tokens.operation.ts";
import { revokeAgentToken } from "../operations/revoke-agent-token.operation.ts";

/**
 * Protected token routes: `GET /agent-tokens` (the caller's tokens, or every token with `?all=true` for an admin),
 * `POST /agent-tokens` and `DELETE /agent-tokens/:id`. A user manages their own tokens, an admin every token.
 * `apiKeyReach()` keeps API keys out, and `caller()` keeps agent tokens out. `createAgentToken()` validates the body.
 */
export function agentTokensEndpoint(core: Core) {
  return new Hono<Env>()
    .get("/agent-tokens", async (c) => {
      const all = c.req.query("all") === "true";
      if (all && c.var.user.role !== "admin")
        return c.json({ message: "Only admins can list every token" }, 403);
      return c.json(await listAgentTokens(core, all ? undefined : c.var.user.id));
    })
    .post("/agent-tokens", async (c) =>
      c.json(await createAgentToken(core, c.var.user, await parseBody(c.req)), 201),
    )
    .delete("/agent-tokens/:id", async (c) => {
      await revokeAgentToken(core, c.var.user, c.req.param("id"));
      return c.body(null, 204);
    });
}
