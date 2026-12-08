import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { defineCms, type Schema } from "../index.ts";
import { CLIENT_ID, REDIRECT } from "./oauth-client.ts";
import { base, origin, post, setup, withAdmin } from "./setup.ts";

export const AUTH = `${origin}/_tenon/auth`;
export const MCP = `${origin}/_tenon/mcp`;
type Cms = { fetch(request: Request): Promise<Response> };
type Signed = Pick<ReturnType<typeof setup>, "cms" | "fetch">;

/** `base` with the agent tools on. */
export const agentBase = { ...base, mcp: true } as const;

const baseCms = () => defineCms(agentBase);

export const ed = { name: "Ed", email: "ed@example.com", password: "password123", role: "editor" };

/** An instance with a signed-in admin and a signed-in editor, each with a client. */
export async function withEditor<
  C extends { schema: Schema; fetch(request: Request): Promise<Response> } = ReturnType<
    typeof baseCms
  >,
>(cms: C = baseCms() as never) {
  const env = await withAdmin(cms);
  const { id } = await env.create(ed);
  const editor = setup(env.cms);
  await editor.client.signIn(ed);
  return { ...env, editor: { ...editor, id } };
}

/** `tools/list` with the token, as one plain request. */
export const listTools = (cms: Cms, value: string) =>
  bearer(cms, value)(MCP, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

/** A `fetch` that signs with the token and holds no cookie, like an agent. */
export const bearer =
  (cms: Cms, token: string) =>
  (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${token}`);
    return cms.fetch(new Request(input, { ...init, headers }));
  };

/** An MCP client that signs with the token. */
export async function connect(cms: Cms, token: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP), { fetch: bearer(cms, token) }),
  );
  return client;
}

const base64url = (bytes: ArrayBuffer | Uint8Array) =>
  Buffer.from(bytes as ArrayBuffer).toString("base64url");

/** A form `POST` to the token endpoint, without a cookie. */
export const token = (cms: Cms, body: Record<string, string>) =>
  cms.fetch(
    new Request(`${AUTH}/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
    }),
  );

/**
 * Starts the OAuth flow of the fake agent as the caller of `fetch`: the authorize request.
 * @param query Replaces parameters of the request. `undefined` leaves one out.
 * @returns The page better-auth redirects to, and the PKCE verifier of the request.
 */
export async function authorize(
  fetch: Signed["fetch"],
  query: Record<string, string | undefined> = {},
) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  const all = {
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: MCP,
    state: "s1",
    ...query,
  };
  const params = new URLSearchParams(
    Object.entries(all).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  const res = await fetch(`${AUTH}/oauth2/authorize?${params}`, { redirect: "manual" });
  return { page: new URL(res.headers.get("location") ?? "", origin), verifier, status: res.status };
}

/** Answers the consent page as the caller of `fetch`. `query` is the page's query string. */
export const consent = (fetch: Signed["fetch"], query: string, accept = true) =>
  post(fetch, "/auth/oauth2/consent", { accept, oauth_query: query });

/**
 * Runs the whole OAuth flow of the fake agent as the signed-in user of `env`: authorize, approve, exchange the code.
 * @param query Replaces parameters of the authorize request. `resource: undefined` asks for a token without one.
 */
export async function grant(env: Signed, query: Record<string, string | undefined> = {}) {
  const { page, verifier } = await authorize(env.fetch, query);
  const answer = (await (await consent(env.fetch, page.search.slice(1))).json()) as { url: string };
  const code = new URL(answer.url).searchParams.get("code") ?? "";
  const resource = "resource" in query ? query.resource : MCP;
  const res = await token(env.cms, {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    ...(resource && { resource }),
  });
  return (await res.json()) as { access_token: string; refresh_token?: string; scope?: string };
}

/** Exchanges a refresh token of the fake agent. */
export const refresh = (cms: Cms, refreshToken: string) =>
  token(cms, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: CLIENT_ID,
    resource: MCP,
  });
