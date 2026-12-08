import type { MiddlewareHandler } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import type { Env } from "../../http/middleware/types.ts";
import { PROTECTED_RESOURCE_PATH } from "../oauth-binding.ts";

/**
 * Names the protected resource document on every 401 of the routes it covers, so an agent can start the OAuth
 * sign-in. Without OAuth it sets nothing.
 * @returns The Hono middleware.
 */
export function oauthChallenge(core: Core): MiddlewareHandler<Env> {
  return async (c, next) => {
    await next();
    if (c.res.status !== 401) return;
    const oauth = await core.oauth();
    if (!oauth) return;
    const document = new URL(PROTECTED_RESOURCE_PATH, oauth.resource);
    c.header("WWW-Authenticate", `Bearer resource_metadata="${document}"`);
  };
}
