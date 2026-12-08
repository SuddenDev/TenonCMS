import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { defineCms } from "../index.ts";
import {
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
import { admin, base, origin, post, setup, testDatabase, withAdmin, withMedia } from "./setup.ts";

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

  it("has none with mcp: false", async () => {
    const { cms } = setup(defineCms({ ...base, mcp: false }));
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

  it.each([{ admin: false }, { mcp: false }] as const)(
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
