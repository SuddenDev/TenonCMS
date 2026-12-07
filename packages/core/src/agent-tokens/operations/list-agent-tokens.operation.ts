import type { Core } from "../../cms/runtime/types.ts";
import { findAgentTokens } from "../../db/queries/agent-tokens/find-agent-tokens.query.ts";
import { toAgentToken } from "../to-agent-token.ts";

/**
 * The tokens of one user, expired ones included.
 * @param userId Without it, the tokens of every user.
 */
export async function listAgentTokens(core: Core, userId?: string) {
  return (await findAgentTokens(await core.db(), { userId })).map(toAgentToken);
}
