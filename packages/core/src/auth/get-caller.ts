import { stripSecureCookiePrefix } from "better-auth/cookies";
import { AGENT_TOKEN_PREFIX } from "../agent-tokens/types.ts";
import { API_KEY_HEADER, MCP_PATH } from "../client/constants.ts";
import type { Caller, Core } from "../cms/runtime/types.ts";
import { ForbiddenError } from "../errors.ts";
import { SESSION_HINT } from "./middleware/session-hint.middleware.ts";

/** The cookie that holds the perspective of a signed-in user's reads: `drafts` or `published`. */
export const PREVIEW_COOKIE = "tenon-preview";

/**
 * The caller of a request, and the perspective of its reads.
 * - With an API key: `apiKey` and no user, reading `published`. The key wins over a cookie.
 * - With an agent's credential in `Authorization: Bearer`, on `/mcp` only: its user, reading `published`. It is an
 *   agent token (`tnat_…`) or an OAuth access token for `/mcp`. It wins over a cookie. A tool reads drafts with
 *   `withDrafts()`.
 * - With a session, from the cookie or `Authorization: Bearer` (`tenon login`): its user. `drafts` only with the
 *   preview cookie set to `drafts`.
 *
 * A request without a key, session cookie or bearer token costs no lookup, so a visitor's other cookies never create
 * better-auth. A failed session lookup, e.g. with a bad `secret`, counts as none, so public pages keep working.
 * @returns The user, or `null`, the key, and the perspective.
 * @throws {ForbiddenError} 401 for a key or an agent's credential that is not valid, so a broken one never reads as
 *   a visitor or as a session. 403 for an agent's credential on any path but `/mcp`, without a lookup.
 */
export async function caller(
  {
    getSession,
    getApiKey,
    getAgentUser,
    getOAuthUser,
    sessionCookie,
  }: Pick<Core, "getSession" | "getApiKey" | "getAgentUser" | "getOAuthUser" | "sessionCookie">,
  request: Request,
): Promise<Caller> {
  const key = request.headers.get(API_KEY_HEADER);
  if (key) {
    const apiKey = await getApiKey(key);
    if (!apiKey) throw new ForbiddenError(401);
    return { user: null, apiKey, perspective: "published" };
  }

  const authorization = request.headers.get("authorization") ?? "";
  const token = bearerToken(authorization);
  const agentToken = token?.startsWith(AGENT_TOKEN_PREFIX);
  if (token && (agentToken || isMcpAccessToken(token))) {
    if (new URL(request.url).pathname !== MCP_PATH) throw new ForbiddenError(403);
    const user = await (agentToken ? getAgentUser(token) : getOAuthUser(token));
    if (!user) throw new ForbiddenError(401);
    return { user, perspective: "published" };
  }

  const cookies = (request.headers.get("cookie") ?? "").split(";").map((c) => c.trim());
  const bearer = /^bearer /i.test(authorization);
  if (!bearer && !hasCookie(cookies, sessionCookie))
    return { user: null, perspective: "published" };
  const session = await getSession(request.headers).catch(() => null);
  if (!session) return { user: null, perspective: "published" };
  const drafts = cookies.includes(`${PREVIEW_COOKIE}=drafts`);
  return { user: session.user, perspective: drafts ? "drafts" : "published" };
}

/**
 * Whether a request names no caller and no perspective: no API key, no `Authorization` header, and no session cookie,
 * session hint or preview cookie. It looks up nothing, so a cache decides with it what every visitor MAY share. A
 * cookie of a session that ended still counts as a caller.
 * @param sessionCookie The name of the session cookie, without the secure prefix.
 */
export function isAnonymousRequest(headers: Headers, sessionCookie: string): boolean {
  if (headers.has(API_KEY_HEADER) || headers.has("authorization")) return false;
  const cookies = (headers.get("cookie") ?? "").split(";").map((c) => c.trim());
  return ![sessionCookie, SESSION_HINT, PREVIEW_COOKIE].some((name) => hasCookie(cookies, name));
}

/** Whether the cookies of a request hold the cookie `name`, with or without the secure prefix. */
function hasCookie(cookies: string[], name: string): boolean {
  return cookies.some((cookie) => stripSecureCookiePrefix(cookie.split("=")[0]!) === name);
}

/** The value of `Authorization: Bearer <value>`, or `undefined` for every other scheme. */
function bearerToken(authorization: string) {
  const [scheme, value] = authorization.split(" ");
  return scheme?.toLowerCase() === "bearer" ? value : undefined;
}

/**
 * Whether a bearer value is an OAuth access token for a `/mcp` endpoint: a JWT whose audience names that path. It
 * reads the claims without a check of the signature, so it only tells the kind. A JWT of the host's own sign-in
 * names another audience and stays a session lookup, as does an opaque token.
 */
function isMcpAccessToken(token: string): boolean {
  const [header, payload, signature, ...rest] = token.split(".");
  if (!header || !payload || !signature || rest.length) return false;
  try {
    const claims: unknown = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
    const audience = [(claims as { aud?: unknown } | null)?.aud].flat();
    return audience.some((value) => typeof value === "string" && value.endsWith(MCP_PATH));
  } catch {
    return false;
  }
}
