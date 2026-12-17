import type { BetterAuthOptions } from "better-auth";
import { getCookies, stripSecureCookiePrefix } from "better-auth/cookies";

/**
 * The name of better-auth's session cookie from the host's `advanced` options, without creating better-auth. The
 * secure prefix depends on the request's protocol, so the name has none and callers MUST compare without it.
 */
export function sessionCookieName(advanced: BetterAuthOptions["advanced"]): string {
  // Only the options that name the cookie. Others, like `crossSubDomainCookies`, need the built base URL.
  const { cookiePrefix, cookies } = advanced ?? {};
  return stripSecureCookiePrefix(
    getCookies({ advanced: { cookiePrefix, cookies } }).sessionToken.name,
  );
}
