import { describe, expect, it, vi } from "vitest";
import type { CmsUser } from "../admin/index.d.ts";
import { caller, PREVIEW_COOKIE } from "./get-caller.ts";
import { sessionCookieName } from "./session-cookie.ts";

const user = { id: "u1", email: "a@b.co" } as CmsUser;

function lookup(headers: Record<string, string>, sessionCookie = sessionCookieName(undefined)) {
  const getSession = vi.fn(async () => ({ user }));
  const none = async () => null;
  const core = {
    getSession,
    getApiKey: none,
    getAgentUser: none,
    getOAuthUser: none,
    sessionCookie,
  };
  const result = caller(core, new Request("https://example.com/_tenon/schema", { headers }));
  return { getSession, result };
}

describe("caller()", () => {
  it.each([
    ["no cookie", {}],
    ["unrelated cookies", { cookie: "_ga=1; consent=yes" }],
    ["the preview cookie alone", { cookie: `${PREVIEW_COOKIE}=drafts` }],
    ["a longer cookie name", { cookie: "xbetter-auth.session_token=a.b" }],
    ["a multi-session cookie", { cookie: "better-auth.session_token_multi-abc=a.b" }],
    ["the session data cookie", { cookie: "better-auth.session_data=abc" }],
    ["another scheme", { authorization: "Basic abc" }],
  ])("reads %s as a visitor without a session lookup", async (_, headers) => {
    const { getSession, result } = lookup(headers);

    expect(await result).toEqual({ user: null, perspective: "published" });
    expect(getSession).not.toHaveBeenCalled();
  });

  it.each([
    ["the session cookie", { cookie: "_ga=1; better-auth.session_token=a.b" }],
    ["its __Secure- form", { cookie: "__Secure-better-auth.session_token=a.b; _ga=1" }],
    ["a bearer token", { authorization: "Bearer abc" }],
  ])("looks up the session for %s", async (_, headers) => {
    const { getSession, result } = lookup(headers);

    expect(await result).toEqual({ user, perspective: "published" });
    expect(getSession).toHaveBeenCalledTimes(1);
  });

  it("reads drafts with the session cookie and the preview cookie", async () => {
    const cookie = `better-auth.session_token=a.b; ${PREVIEW_COOKIE}=drafts`;

    expect(await lookup({ cookie }).result).toEqual({ user, perspective: "drafts" });
  });

  it("follows the host's cookie prefix and cookie name", async () => {
    const prefixed = sessionCookieName({ cookiePrefix: "acme" });
    expect(lookup({ cookie: "acme.session_token=a.b" }, prefixed).getSession).toHaveBeenCalled();
    expect(
      lookup({ cookie: "better-auth.session_token=a.b" }, prefixed).getSession,
    ).not.toHaveBeenCalled();

    const named = sessionCookieName({ cookies: { session_token: { name: "sid" } } });
    expect(lookup({ cookie: "__Secure-sid=a.b" }, named).getSession).toHaveBeenCalled();
  });
});
