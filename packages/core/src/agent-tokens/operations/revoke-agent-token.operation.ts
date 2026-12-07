import type { CmsUser } from "../../admin/index.d.ts";
import type { Core } from "../../cms/runtime/types.ts";
import { deleteAgentToken } from "../../db/queries/agent-tokens/delete-agent-token.query.ts";
import { notFound } from "../../http/errors.ts";

/**
 * Deletes a token, so its next request answers `401`. A user revokes their own tokens, an admin every token. A token
 * writes as its user, so no document names the token and no row has to stay.
 * @throws {HTTPException} 404 for an unknown token and for another user's token.
 */
export async function revokeAgentToken(core: Core, user: CmsUser, id: string) {
  const owner = user.role === "admin" ? undefined : user.id;
  if (!(await deleteAgentToken(await core.db(), id, owner))) throw notFound();
}
