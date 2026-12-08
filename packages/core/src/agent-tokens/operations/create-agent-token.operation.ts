import { z } from "zod";
import type { CmsUser } from "../../admin/index.d.ts";
import type { Core } from "../../cms/runtime/types.ts";
import { findAgentTokens } from "../../db/queries/agent-tokens/find-agent-tokens.query.ts";
import { ForbiddenError } from "../../errors.ts";
import { canUseAgentTools } from "../../mcp/tool-access.ts";
import { validateInput } from "../../schema/validation/validate-input.ts";
import { toAgentToken } from "../to-agent-token.ts";
import {
  AGENT_TOKEN_CONFIG,
  AGENT_TOKEN_DAYS,
  DAY_IN_SECONDS,
  type NewAgentToken,
} from "../types.ts";

// `Core` hides better-auth's API from the type checker, so the method is typed here.
type Api = {
  createApiKey(context: { body: object }): Promise<{ id: string; key: string }>;
};

// better-auth limits names to 32 characters. A token MUST expire, so `expiresIn` is required.
const agentTokenInput = z.object({
  name: z.string().trim().min(1).max(32),
  expiresIn: z.literal(AGENT_TOKEN_DAYS.map((days) => days * DAY_IN_SECONDS)),
});

/**
 * Creates a token that acts as `user`, through better-auth, which stores only its hash.
 * @param data `name`, and `expiresIn` in seconds: 30, 90 or 365 days.
 * @returns The token with its secret. The secret is never readable again.
 * @throws {ValidationError} For a bad name or lifetime.
 * @throws {ForbiddenError} 403 for a role that `mcp.roles` gives no tool.
 */
export async function createAgentToken(
  core: Core,
  user: CmsUser,
  data: unknown,
): Promise<NewAgentToken> {
  if (!core.mcp || !canUseAgentTools(core.mcp, user.role)) throw new ForbiddenError(403);
  const { name, expiresIn } = validateInput(agentTokenInput, data);

  const { api } = (await core.auth()) as unknown as { api: Api };
  // A call without headers is trusted, so it passes `apiKeyRoutesOff()`.
  const { id, key } = await api.createApiKey({
    body: { configId: AGENT_TOKEN_CONFIG, userId: user.id, name, expiresIn },
  });

  const [row] = await findAgentTokens(await core.db(), { id });
  return { ...toAgentToken(row), token: key };
}
