import type { CmsUser } from "../../admin/index.d.ts";
import type { Core } from "../../cms/runtime/types.ts";
import { deleteConnectedAgents } from "../../db/queries/connected-agents/delete-connected-agents.query.ts";
import { findConnectedAgents } from "../../db/queries/connected-agents/find-connected-agents.query.ts";
import { notFound } from "../../http/errors.ts";

/**
 * Disconnects an agent: deletes its consent and its tokens, so it gets no new token and has to ask again. An access
 * token it holds is not stored and works until it expires, for up to an hour. A user disconnects their own agents,
 * an admin every agent.
 * @param id The id of the consent.
 * @throws {HTTPException} 404 for an unknown agent, for another user's agent and on a site without OAuth.
 */
export async function revokeConnectedAgent(core: Core, user: CmsUser, id: string): Promise<void> {
  if (!(await core.oauth())) throw notFound();
  const db = await core.db();
  const owner = user.role === "admin" ? undefined : user.id;
  const [agent] = await findConnectedAgents(db, { id, userId: owner });
  if (!agent?.userId) throw notFound();
  await deleteConnectedAgents(db, agent.userId, agent.clientId);
}
