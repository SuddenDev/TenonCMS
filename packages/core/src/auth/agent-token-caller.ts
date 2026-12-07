import type { CmsUser } from "../admin/index.d.ts";
import { AGENT_TOKEN_CONFIG } from "../agent-tokens/types.ts";

// `Core` hides better-auth's API from the type checker, so the methods are typed here.
type Api = {
  verifyApiKey(context: { body: { key: string; configId: string } }): Promise<{
    key: { referenceId: string } | null;
  }>;
  activeUser(context: { body: { userId: string } }): Promise<{ user: CmsUser | null }>;
};

/**
 * The user of an agent token, with their current role. The token is verified against the configuration of agent
 * tokens, so an API key never passes. Verifying counts a use of the token.
 * @returns `null` for an unknown or expired token and for a deleted or deactivated user.
 */
export async function agentTokenUser(auth: unknown, token: string): Promise<CmsUser | null> {
  const { api } = auth as { api: Api };
  const { key } = await api.verifyApiKey({ body: { key: token, configId: AGENT_TOKEN_CONFIG } });
  if (!key) return null;
  return (await api.activeUser({ body: { userId: key.referenceId } })).user;
}
