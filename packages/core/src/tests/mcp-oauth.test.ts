import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { defineCms } from "../index.ts";
import {
  agentBase as base,
  AUTH,
  authorize,
  bearer,
  connect,
  consent,
  ed,
  grant,
  listTools,
  MCP as RESOURCE,
  refresh,
  withEditor,
} from "./agents.ts";
import { png } from "./fixtures.ts";
import { CLIENT_NAME, REDIRECT } from "./oauth-client.ts";
import { admin, origin, post, setup, testDatabase, testDb, withAdmin, withMedia } from "./setup.ts";

/** An unsigned JWT with the given claims. */
const jwt = (claims: object) =>
  [{ alg: "EdDSA", typ: "at+jwt" }, claims, "signature"]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");

vi.mock("../auth/public-fetch.ts", async () => ({
  publicFetch: (await import("./oauth-client.ts")).clientDocumentFetch,
}));

const PROTECTED = "/.well-known/oauth-protected-resource/_tenon/mcp";
const SERVER = "/.well-known/oauth-authorization-server/_tenon/auth";
type Fetches = { fetch(request: Request): Promise<Response> };
const get = (cms: Fetches, url: string) => cms.fetch(new Request(url));
/** A JSON `POST` to `/mcp`, as an agent sends it: no cookie and no `Origin`. */
const call = (cms: Fetches, url = RESOURCE, authorization?: string) =>
  cms.fetch(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(authorization && { authorization }) },
      body: "{}",
    }),
  );

afterEach(() => vi.unstubAllEnvs());

describe("the authorization server", () => {
  it("refuses dynamic client registration", async () => {
    const { cms } = await withAdmin(defineCms(base));
    const res = await cms.fetch(
      new Request(`${AUTH}/oauth2/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client_name: "x", redirect_uris: ["http://127.0.0.1:33418/cb"] }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("serves the keys", async () => {
    const { cms } = await withAdmin(defineCms(base));
    expect((await cms.fetch(new Request(`${AUTH}/jwks`))).status).toBe(200);
  });

  it("issues no JWT of the session", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    expect((await fetch(`${AUTH}/token`)).status).toBe(404);
    expect((await fetch(`${AUTH}/get-session`)).headers.has("set-auth-jwt")).toBe(false);
  });

  it("has no authorization server with admin: false", async () => {
    const { cms } = setup(defineCms({ ...base, admin: false }));
    expect((await cms.fetch(new Request(`${AUTH}/jwks`))).status).toBe(404);
  });

  it.each([undefined, false])("has none with mcp: %s", async (mcp) => {
    const { cms } = setup(defineCms({ ...base, mcp }));
    expect((await cms.fetch(new Request(`${AUTH}/jwks`))).status).toBe(404);
  });

  it("has none on a site without https", async () => {
    const { cms } = setup(defineCms({ ...base, site: { url: "http://cms.example" } }));
    expect((await cms.fetch(new Request("http://cms.example/_tenon/auth/jwks"))).status).toBe(404);
  });

  it("has none in production without a base URL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", undefined);
    const { cms } = setup(defineCms(base));
    await cms.users.create({ name: "Admin", email: "a@b.co", password: "password123" });
    expect((await cms.fetch(new Request(`${AUTH}/jwks`))).status).toBe(404);
  });

  it("has its tables in development on a database that production migrated", async () => {
    const { database } = testDb();
    vi.stubEnv("BETTER_AUTH_URL", undefined);
    vi.stubEnv("__TENON_DEV_ORIGIN", undefined);
    vi.stubEnv("NODE_ENV", "production");
    await defineCms({ ...base, database }).users.list();

    vi.stubEnv("NODE_ENV", "development");
    const { cms } = setup(defineCms({ ...base, database }));
    const res = await cms.fetch(new Request("http://localhost:4329/_tenon/auth/jwks"));
    expect(res.status).toBe(200);
  });

  it("binds to the first request's origin in development, after a call without a request", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("BETTER_AUTH_URL", undefined);
    vi.stubEnv("__TENON_DEV_ORIGIN", undefined);
    const { cms } = setup(defineCms(base));
    await cms.users.list();
    const res = await cms.fetch(new Request("http://localhost:4329/_tenon/auth/jwks"));
    expect(res.status).toBe(200);
  });
});

describe("discovery", () => {
  it("serves the two root documents", async () => {
    const { cms } = setup(defineCms(base));
    const resource = await (await get(cms, `${origin}${PROTECTED}`)).json();
    const server = await (await get(cms, `${origin}${SERVER}`)).json();

    expect(resource).toMatchObject({ resource: RESOURCE, authorization_servers: [AUTH] });
    expect(server).toMatchObject({
      issuer: AUTH,
      authorization_endpoint: `${AUTH}/oauth2/authorize`,
      token_endpoint: `${AUTH}/oauth2/token`,
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
    });
    expect(server).not.toHaveProperty("registration_endpoint");
  });

  it("answers 404 to every other path under /.well-known", async () => {
    const { cms } = setup(defineCms(base));
    for (const path of [
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-authorization-server",
      "/.well-known/openid-configuration",
      `${PROTECTED}/more`,
    ])
      expect((await get(cms, `${origin}${path}`)).status, path).toBe(404);
  });

  it("names the resource document on a 401 of /mcp", async () => {
    const { cms } = setup(defineCms(base));
    const challenge = `Bearer resource_metadata="${origin}${PROTECTED}"`;
    const none = await call(cms);
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toBe(challenge);

    const bad = await call(cms, RESOURCE, "Bearer tnat_nope");
    expect(bad.status).toBe(401);
    expect(bad.headers.get("www-authenticate")).toBe(challenge);
  });

  it("sends no challenge on a 401 of another route", async () => {
    const { cms } = setup(defineCms(base));
    const res = await get(cms, `${origin}/_tenon/schema`);
    expect(res.status).toBe(401);
    expect(res.headers.has("www-authenticate")).toBe(false);
  });

  it.each([{ admin: false }, { mcp: false }, { mcp: undefined }] as const)(
    "has no documents and no challenge with %o",
    async (off) => {
      const { cms } = setup(defineCms({ ...base, ...off }));
      expect((await get(cms, `${origin}${PROTECTED}`)).status).toBe(404);
      expect((await get(cms, `${origin}${SERVER}`)).status).toBe(404);
      const res = await call(cms);
      expect(res.headers.has("www-authenticate")).toBe(false);
    },
  );

  it("has no documents and no challenge in production without a base URL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", undefined);
    const { cms } = setup(defineCms(base));
    expect((await get(cms, `${origin}${PROTECTED}`)).status).toBe(404);
    const res = await call(cms);
    expect(res.status).toBe(401);
    expect(res.headers.has("www-authenticate")).toBe(false);
  });

  it("names the first request's origin in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("BETTER_AUTH_URL", undefined);
    vi.stubEnv("__TENON_DEV_ORIGIN", undefined);
    const { cms } = setup(defineCms(base));
    await cms.users.list();
    const dev = "http://localhost:4329";
    expect(await (await get(cms, `${dev}${PROTECTED}`)).json()).toMatchObject({
      resource: `${dev}/_tenon/mcp`,
      authorization_servers: [`${dev}/_tenon/auth`],
    });
  });

  it("names the request's host in development, not the address the adapter listens on", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("BETTER_AUTH_URL", undefined);
    vi.stubEnv("__TENON_DEV_ORIGIN", "http://[::1]:4329");
    const { cms } = setup(defineCms(base));
    const dev = "http://localhost:4329";
    expect(await (await get(cms, `${dev}${PROTECTED}`)).json()).toMatchObject({
      resource: `${dev}/_tenon/mcp`,
      authorization_servers: [`${dev}/_tenon/auth`],
    });
  });
});

describe("an OAuth token", () => {
  it("acts as its user on /mcp", async () => {
    const env = await withAdmin(defineCms(base));
    const { access_token } = await grant(env);
    const mcp = await connect(env.cms, access_token);

    const result = await mcp.callTool({
      name: "create_document",
      arguments: { collection: "posts", data: { title: "Hello" } },
    });
    expect(result.isError).not.toBe(true);
    expect(await env.cms.find("posts")).toMatchObject([{ title: "Hello", createdBy: env.me.id }]);
  });

  it("refreshes without a new sign-in, also after the user signed out", async () => {
    const env = await withAdmin(defineCms(base));
    const first = await grant(env);
    await env.client.signOut();

    const res = await refresh(env.cms, first.refresh_token!);
    expect(res.status).toBe(200);
    const next = (await res.json()) as { access_token: string };
    expect((await listTools(env.cms, next.access_token)).status).toBe(200);
  });

  it("counts a role change and a deactivation at the next request", async () => {
    const guarded = defineCms({
      ...base,
      collections: {
        pages: {
          fields: { title: { type: "text" } },
          access: { create: ({ user }) => user?.role === "admin" },
        },
      },
    });
    const { cms, fetch, editor } = await withEditor(guarded);
    const { access_token } = await grant(editor);
    const createPage = async () => {
      const mcp = await connect(cms, access_token);
      const result = await mcp.callTool({
        name: "create_document",
        arguments: { collection: "pages", data: { title: "X" } },
      });
      return result.isError === true;
    };
    expect(await createPage()).toBe(true);

    await post(fetch, "/auth/admin/set-role", { userId: editor.id, role: "admin" });
    expect(await createPage()).toBe(false);

    await cms.users.deactivate(ed.email);
    expect((await listTools(cms, access_token)).status).toBe(401);
  });

  it("answers 401 for the token of a deleted user, and ends its refresh", async () => {
    const { cms, editor } = await withEditor();
    const tokens = await grant(editor);
    expect((await listTools(cms, tokens.access_token)).status).toBe(200);

    await cms.users.remove(ed.email);
    expect((await listTools(cms, tokens.access_token)).status).toBe(401);
    expect((await refresh(cms, tokens.refresh_token!)).status).toBe(400);
  });

  it("answers 401 after an hour", async () => {
    const env = await withAdmin(defineCms(base));
    const { access_token } = await grant(env);
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    vi.setSystemTime(Date.now() + 61 * 60_000);
    expect((await listTools(env.cms, access_token)).status).toBe(401);
  });

  it("answers 401 to a token of another site", async () => {
    const other = await withAdmin(defineCms({ ...base, secret: "y".repeat(32) }));
    const { access_token } = await grant(other);
    const { cms } = await withAdmin(defineCms(base));
    const res = await listTools(cms, access_token);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("answers 401 to a token that was asked for without a resource", async () => {
    const env = await withAdmin(defineCms(base));
    const { access_token } = await grant(env, { resource: undefined });
    expect(access_token).toBeTruthy();
    expect((await listTools(env.cms, access_token)).status).toBe(401);
  });

  it("issues no token for another resource", async () => {
    const env = await withAdmin(defineCms(base));
    const { page } = await authorize(env.fetch, { resource: "https://other.example/mcp" });
    expect(page.searchParams.get("code")).toBeNull();
    expect(page.pathname).not.toBe("/admin/consent");
  });

  it.each([
    ["a protected route", "GET", "/schema"],
    ["a content read", "GET", "/posts"],
    ["a content write", "POST", "/posts"],
    ["the token routes", "POST", "/agent-tokens"],
  ])("answers 403 on %s", async (_name, method, path) => {
    const env = await withAdmin(defineCms(base));
    const { access_token } = await grant(env);
    const res = await bearer(env.cms, access_token)(`${origin}/_tenon${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: method === "POST" ? JSON.stringify({ title: "X", name: "B", expiresIn: 86_400 }) : null,
    });
    expect(res.status).toBe(403);
    expect(await env.cms.find("posts")).toHaveLength(0);
    expect(await env.client.agentTokens.list()).toHaveLength(0);
  });

  it("answers 403 off /mcp without a lookup, also for a token that is not valid", async () => {
    const { cms } = setup(defineCms(base));
    const forged = jwt({ sub: "x", aud: RESOURCE });
    expect((await bearer(cms, forged)(`${origin}/_tenon/posts`)).status).toBe(403);
    expect((await listTools(cms, forged)).status).toBe(401);
  });

  it("reads a JWT of the host's own sign-in as no session, like every unknown bearer token", async () => {
    const { cms } = setup(defineCms(base));
    const foreign = jwt({ sub: "x", aud: "https://api.example" });
    const visitor = await get(cms, `${origin}/_tenon/posts`);
    expect((await bearer(cms, foreign)(`${origin}/_tenon/posts`)).status).toBe(visitor.status);
    const page = new Request(`${origin}/blog`, { headers: { authorization: `Bearer ${foreign}` } });
    await expect(cms.withSession(page)).resolves.toBeDefined();
    expect((await listTools(cms, foreign)).status).toBe(401);
  });

  it("is refused in cms.withSession()", async () => {
    const env = await withAdmin(defineCms(base));
    const { access_token } = await grant(env);
    const page = new Request(`${origin}/blog`, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    await expect(env.cms.withSession(page)).rejects.toMatchObject({ status: 403 });
  });

  it("is refused on a media file with a read rule", async () => {
    const env = withMedia({ access: { read: () => true } }, { mcp: true });
    await env.client.signUp(admin);
    const { access_token } = await grant(env);
    const file = await env.cms.media.upload(png, { filename: "dot.png", mimeType: "image/png" });
    expect((await bearer(env.cms, access_token)(`${origin}${file.url}`)).status).toBe(403);
  });

  it("makes no session on better-auth's own routes", async () => {
    const env = await withAdmin(defineCms(base));
    const { access_token } = await grant(env);
    const res = await bearer(env.cms, access_token)(`${AUTH}/get-session`);
    expect(await res.json()).toBeNull();
  });
});

describe("the consent", () => {
  it("sends a visitor to the consent page, which is the sign-in target too", async () => {
    const { cms } = await withAdmin(defineCms(base));
    const visitor = setup(cms);
    const { page } = await authorize(visitor.fetch);
    expect(page.pathname).toBe("/admin/consent");
    expect(page.searchParams.get("client_id")).toBeTruthy();
    expect((await consent(visitor.fetch, page.search.slice(1))).status).toBe(401);

    await visitor.client.signIn(admin);
    const answer = await consent(visitor.fetch, page.search.slice(1));
    const { url } = (await answer.json()) as { url: string };
    expect(url.startsWith(`${REDIRECT}?`)).toBe(true);
    expect(new URL(url).searchParams.get("code")).toBeTruthy();
  });

  it("gives no code when the user denies", async () => {
    const env = await withAdmin(defineCms(base));
    const { page } = await authorize(env.fetch);
    const answer = await consent(env.fetch, page.search.slice(1), false);
    const back = new URL(((await answer.json()) as { url: string }).url);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBeNull();
  });

  it("answers 400 to a changed query", async () => {
    const env = await withAdmin(defineCms(base));
    const { page } = await authorize(env.fetch);
    page.searchParams.set("redirect_uri", "https://evil.example/callback");
    expect((await consent(env.fetch, page.search.slice(1))).status).toBe(400);
  });

  it("skips the page for a client the user approved before", async () => {
    const env = await withAdmin(defineCms(base));
    await grant(env);
    const { page } = await authorize(env.fetch);
    expect(page.origin + page.pathname).toBe(REDIRECT);
    expect(page.searchParams.get("code")).toBeTruthy();
  });
});

describe("a full backup", () => {
  it("holds no OAuth table, and a restore disconnects every agent", async () => {
    const a = await withAdmin(defineCms({ ...base, database: testDatabase() }));
    await grant(a);
    const summary = await a.cms.exportSummary({ scope: "full" });
    const oauthTables = Object.keys(summary.tables).filter((t) => /^(jwks|oauth)/i.test(t));
    expect(oauthTables).toEqual([]);

    const b = await withAdmin(defineCms({ ...base, database: testDatabase() }));
    const tokens = await grant(b);
    const archive = await new Response(await a.cms.export({ scope: "full" })).blob();
    await b.cms.import(archive, { mode: "replace" });

    expect((await refresh(b.cms, tokens.refresh_token!)).status).toBe(400);
    await b.client.signIn(admin);
    const { page } = await authorize(b.fetch);
    expect(page.pathname).toBe("/admin/consent");
    expect((await listTools(b.cms, (await grant(b)).access_token)).status).toBe(200);
  });
});

describe("connected agents", () => {
  it("lists the agents a user approved, with the client's name and host", async () => {
    const env = await withAdmin(defineCms(base));
    expect(await env.client.connectedAgents.list()).toEqual([]);
    await grant(env);

    const [agent] = await env.client.connectedAgents.list();
    expect(agent).toMatchObject({
      name: CLIENT_NAME,
      host: "agent.example",
      user: { id: env.me.id, email: admin.email },
    });
    expect(new Date(agent!.connectedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(JSON.stringify(agent)).not.toMatch(/token|secret/i);
  });

  it("lists a user's own agents, and every agent for an admin", async () => {
    const { client, editor } = await withEditor();
    await grant(editor);

    expect(await client.connectedAgents.list()).toEqual([]);
    expect(await editor.client.connectedAgents.list()).toHaveLength(1);
    const all = await client.connectedAgents.list({ all: true });
    expect(all.map((agent) => agent.user?.email)).toEqual([ed.email]);
    await expect(editor.client.connectedAgents.list({ all: true })).rejects.toMatchObject({
      status: 403,
    });
  });

  it("lets a user disconnect their own agent and an admin every agent", async () => {
    const env = await withEditor();
    await grant(env);
    await grant(env.editor);
    const [mine] = await env.client.connectedAgents.list();
    const [eds] = await env.editor.client.connectedAgents.list();

    await expect(env.editor.client.connectedAgents.revoke(mine!.id)).rejects.toMatchObject({
      status: 404,
    });
    await expect(env.client.connectedAgents.revoke("missing")).rejects.toMatchObject({
      status: 404,
    });
    await env.client.connectedAgents.revoke(eds!.id);
    expect(await env.editor.client.connectedAgents.list()).toEqual([]);
    expect(await env.client.connectedAgents.list()).toHaveLength(1);
  });

  it("ends the refresh of a disconnected agent, which has to ask again", async () => {
    const env = await withEditor();
    const tokens = await grant(env);
    const others = await grant(env.editor);
    const [agent] = await env.client.connectedAgents.list();
    await env.client.connectedAgents.revoke(agent!.id);

    expect((await refresh(env.cms, tokens.refresh_token!)).status).toBe(400);
    const { page } = await authorize(env.fetch);
    expect(page.pathname).toBe("/admin/consent");
    expect((await refresh(env.cms, others.refresh_token!)).status).toBe(200);
  });

  it("disconnects the agents of a deleted user", async () => {
    const { cms, client, editor } = await withEditor();
    const tokens = await grant(editor);
    await cms.users.remove(ed.email);

    expect(await client.connectedAgents.list({ all: true })).toEqual([]);
    expect((await refresh(cms, tokens.refresh_token!)).status).toBe(400);
  });

  it("refuses an API key, an agent token and an OAuth token", async () => {
    const env = await withAdmin(defineCms(base));
    const { access_token } = await grant(env);
    const { key } = await env.client.apiKeys.create({ name: "CI", permissions: {} });
    const { token } = await env.client.agentTokens.create({ name: "A", expiresIn: 30 * 86_400 });
    const [agent] = await env.client.connectedAgents.list();
    const url = `${origin}/_tenon/connected-agents`;

    const credentials: Record<string, string>[] = [
      { "x-api-key": key },
      { authorization: `Bearer ${token}` },
      { authorization: `Bearer ${access_token}` },
    ];
    for (const headers of credentials) {
      expect((await env.cms.fetch(new Request(url, { headers }))).status).toBe(403);
      const remove = new Request(`${url}/${agent!.id}`, { method: "DELETE", headers });
      expect((await env.cms.fetch(remove)).status).toBe(403);
    }
    expect((await env.cms.fetch(new Request(url))).status).toBe(401);
    expect(await env.client.connectedAgents.list()).toHaveLength(1);
  });

  it.each([undefined, false])("has no agent routes with mcp: %s", async (mcp) => {
    const { client } = await withAdmin(defineCms({ ...base, mcp }));
    await expect(client.connectedAgents.list()).rejects.toMatchObject({ status: 404 });
  });

  it("lists nothing on a site without OAuth", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", undefined);
    const { client } = await withAdmin(defineCms(base));
    expect(await client.connectedAgents.list()).toEqual([]);
    await expect(client.connectedAgents.revoke("x")).rejects.toMatchObject({ status: 404 });
  });
});
