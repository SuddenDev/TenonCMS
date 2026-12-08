import { isAPIError } from "@better-auth/core/utils/is-api-error";
import { verifyBearerToken } from "better-auth/oauth2";
import type { CmsUser } from "../admin/index.d.ts";
import type { OAuthBinding } from "./oauth-binding.ts";

// `Core` hides better-auth's API from the type checker, so the methods are typed here.
type Api = {
  getJwks(): Promise<{ keys: Record<string, unknown>[] }>;
  activeUser(context: { body: { userId: string } }): Promise<{ user: CmsUser | null }>;
};

/**
 * The user of an OAuth access token, with their current role. The token MUST be signed by this site, name this site
 * as issuer and `/mcp` as audience, name its client and be unexpired. The keys come from better-auth in-process and
 * are cached per instance.
 * @returns `null` for every token that fails the check and for a deleted or deactivated user.
 * @throws What reading the keys throws, so a broken key store never reads as a bad token.
 */
export async function oauthUser(
  auth: unknown,
  { issuer, resource }: OAuthBinding,
  token: string,
): Promise<CmsUser | null> {
  const { api } = auth as { api: Api };
  const claims = await verifyBearerToken(token, {
    verifyOptions: { issuer, audience: resource, requiredClaims: ["azp"] },
    jwksFetch: () => api.getJwks(),
    jwksCacheKey: api,
  }).catch((error: unknown) => {
    if (isAPIError(error) && error.status === "UNAUTHORIZED") return null;
    throw error;
  });
  if (!claims?.sub) return null;
  return (await api.activeUser({ body: { userId: claims.sub } })).user;
}
