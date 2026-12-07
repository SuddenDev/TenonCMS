import { AGENT_TOKEN_PREFIX } from "../agent-tokens/types.ts";
import { API_KEY_HEADER, MCP_PATH } from "../client/constants.ts";
import type { Caller, Core } from "../cms/runtime/types.ts";
import { ForbiddenError } from "../errors.ts";

/** The cookie that holds the perspective of a signed-in user's reads: `drafts` or `published`. */
export const PREVIEW_COOKIE = "tenon-preview";

/**
 * The caller of a request, and the perspective of its reads.
 * - With an API key: `apiKey` and no user, reading `published`. The key wins over a cookie.
 * - With an agent token in `Authorization: Bearer`, on `/mcp` only: its user, reading `published`. The token wins
 *   over a cookie. A tool reads drafts with `withDrafts()`.
 * - With a session, from the cookie or `Authorization: Bearer` (`tenon login`): its user. `drafts` only with the
 *   preview cookie set to `drafts`.
 *
 * A request without a key, cookie or bearer token costs no lookup. A failed session lookup, e.g. with a bad `secret`, counts as none,
 * so public pages keep working.
 * @returns The user, or `null`, the key, and the perspective.
 * @throws {ForbiddenError} 401 for a key or an agent token that is not valid, so a broken one never reads as a visitor
 *   or as a session. 403 for an agent token on any path but `/mcp`, without a lookup.
 */
export async function caller(
  { getSession, getApiKey, getAgentUser }: Pick<Core, "getSession" | "getApiKey" | "getAgentUser">,
  request: Request,
): Promise<Caller> {
  const key = request.headers.get(API_KEY_HEADER);
  if (key) {
    const apiKey = await getApiKey(key);
    if (!apiKey) throw new ForbiddenError(401);
    return { user: null, apiKey, perspective: "published" };
  }

  const authorization = request.headers.get("authorization") ?? "";
  const token = agentToken(authorization);
  if (token) {
    if (new URL(request.url).pathname !== MCP_PATH) throw new ForbiddenError(403);
    const user = await getAgentUser(token);
    if (!user) throw new ForbiddenError(401);
    return { user, perspective: "published" };
  }

  const cookie = request.headers.get("cookie") ?? "";
  const bearer = /^bearer /i.test(authorization);
  if (!cookie && !bearer) return { user: null, perspective: "published" };
  const session = await getSession(request.headers).catch(() => null);
  if (!session) return { user: null, perspective: "published" };
  const drafts = cookie.split(";").some((c) => c.trim() === `${PREVIEW_COOKIE}=drafts`);
  return { user: session.user, perspective: drafts ? "drafts" : "published" };
}

/** The token of `Authorization: Bearer tnat_…`, or `undefined` for every other value. */
function agentToken(authorization: string) {
  const [scheme, value] = authorization.split(" ");
  const bearer = scheme?.toLowerCase() === "bearer";
  return bearer && value?.startsWith(AGENT_TOKEN_PREFIX) ? value : undefined;
}
