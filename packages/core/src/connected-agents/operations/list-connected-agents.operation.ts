import type { Core } from "../../cms/runtime/types.ts";
import { findConnectedAgents } from "../../db/queries/connected-agents/find-connected-agents.query.ts";
import { toConnectedAgent } from "../to-connected-agent.ts";
import type { ConnectedAgent } from "../types.ts";

/**
 * The agents one user approved with OAuth. A site without OAuth has none, and no tables to read.
 * @param userId Without it, the agents of every user.
 */
export async function listConnectedAgents(core: Core, userId?: string): Promise<ConnectedAgent[]> {
  if (!(await core.oauth())) return [];
  return (await findConnectedAgents(await core.db(), { userId })).map(toConnectedAgent);
}
