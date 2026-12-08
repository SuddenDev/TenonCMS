import { Hono } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import type { Env } from "../../http/middleware/types.ts";
import { listConnectedAgents } from "../operations/list-connected-agents.operation.ts";
import { revokeConnectedAgent } from "../operations/revoke-connected-agent.operation.ts";

/**
 * Protected routes of the agents that signed in with OAuth: `GET /connected-agents` (the caller's agents, or every
 * agent with `?all=true` for an admin) and `DELETE /connected-agents/:id`. A user manages their own agents, an admin
 * every agent. `apiKeyReach()` keeps API keys out, and `caller()` keeps agents out.
 */
export function connectedAgentsEndpoint(core: Core) {
  return new Hono<Env>()
    .get("/connected-agents", async (c) => {
      const all = c.req.query("all") === "true";
      if (all && c.var.user.role !== "admin")
        return c.json({ message: "Only admins can list every agent" }, 403);
      return c.json(await listConnectedAgents(core, all ? undefined : c.var.user.id));
    })
    .delete("/connected-agents/:id", async (c) => {
      await revokeConnectedAgent(core, c.var.user, c.req.param("id"));
      return c.body(null, 204);
    });
}
