import { API_KEY_CONFIG, type ApiKeyCaller, type ApiKeyPermissions } from "../api-keys/types.ts";

// `Core` hides better-auth's API from the type checker, so the method is typed here.
type Api = {
  verifyApiKey(context: { body: { key: string; configId: string } }): Promise<{
    key: { id: string; name: string | null; permissions: ApiKeyPermissions | null } | null;
  }>;
};

/**
 * Verifies an API key against the configuration of API keys. Verifying counts a use of the key.
 * @returns The key, or `null` for an unknown, revoked or expired key, and for a key of another configuration, like
 *   an agent token.
 */
export async function apiKeyCaller(auth: unknown, key: string): Promise<ApiKeyCaller | null> {
  const { key: found } = await (auth as { api: Api }).api.verifyApiKey({
    body: { key, configId: API_KEY_CONFIG },
  });
  if (!found) return null;
  return { id: found.id, name: found.name, permissions: found.permissions ?? {} };
}
