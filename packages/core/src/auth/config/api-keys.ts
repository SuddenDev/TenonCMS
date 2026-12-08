import { apiKey, defaultKeyHasher } from "@better-auth/api-key";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { generateRandomString } from "better-auth/crypto";
import type { BetterAuthPlugin } from "better-auth";
import { AGENT_TOKEN_CONFIG, AGENT_TOKEN_PREFIX } from "../../agent-tokens/types.ts";
import { API_KEY_CONFIG } from "../../api-keys/types.ts";
import { API_KEY_HEADER } from "../../client/constants.ts";

const KEY_LENGTH = 64;
const START_LENGTH = 6;

// A key never becomes a session, so better-auth's own endpoints ignore it. better-auth's per-key rate limit is off:
// its default allows 10 requests a day.
const shared = {
  enableSessionForAPIKeys: false,
  rateLimit: { enabled: false },
  defaultKeyLength: KEY_LENGTH,
};

/**
 * better-auth's `apiKey()` as core uses it, with one configuration for API keys and one for agent tokens. `caller()`
 * verifies both, each against its own configuration. A token carries a prefix, a name and a user.
 */
export const apiKeys = () =>
  apiKey([
    {
      ...shared,
      configId: API_KEY_CONFIG,
      apiKeyHeaders: API_KEY_HEADER,
      startingCharactersConfig: { charactersLength: START_LENGTH },
    },
    {
      ...shared,
      configId: AGENT_TOKEN_CONFIG,
      defaultPrefix: AGENT_TOKEN_PREFIX,
      requireName: true,
      startingCharactersConfig: { charactersLength: AGENT_TOKEN_PREFIX.length + START_LENGTH },
    },
  ]);

/**
 * A new secret as {@link apiKeys} creates one for an API key, for rolling it. A host's own `api-key` plugin with another length,
 * prefix or hashing MUST NOT roll keys this way.
 * @returns The secret, its hash for the `key` column, and its first characters for `start`.
 */
export async function newApiKeySecret() {
  const key = generateRandomString(KEY_LENGTH, "a-z", "A-Z");
  return { key, hash: await defaultKeyHasher(key), start: key.slice(0, START_LENGTH) };
}

/**
 * Refuses better-auth's `/api-key/*` routes over HTTP, so a user cannot create a key for themselves there. Core's
 * `/api-keys` routes check the role and call better-auth without a request.
 */
export const apiKeyRoutesOff = () =>
  ({
    id: "tenon-api-key-routes-off",
    hooks: {
      before: [
        {
          matcher: (ctx) => !!ctx.request && !!ctx.path?.startsWith("/api-key/"),
          handler: createAuthMiddleware(async () => {
            throw new APIError("FORBIDDEN", { message: "Use /api-keys" });
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
