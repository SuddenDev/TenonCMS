import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { AGENT_TOKEN_PREFIX } from "../agent-tokens/types.ts";
import { defineCms } from "../index.ts";
import { png } from "./fixtures.ts";
import { admin, base, origin, post, setup, withAdmin, withMedia } from "./setup.ts";

const DAY = 86_400;
const MCP = `${origin}/_tenon/mcp`;
type Cms = { fetch(request: Request): Promise<Response> };

/** A `fetch` that signs with the token and holds no cookie, like an agent. */
const bearer =
  (cms: Cms, token: string) =>
  (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers);
    headers.set("authorization", `Bearer ${token}`);
    return cms.fetch(new Request(input, { ...init, headers }));
  };

/** An MCP client that signs with the token. */
async function connect(cms: Cms, token: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP), { fetch: bearer(cms, token) }),
  );
  return client;
}

/** `tools/list` with the token, as one plain request. */
const listTools = (cms: Cms, token: string) =>
  bearer(cms, token)(MCP, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
const ed = { name: "Ed", email: "ed@example.com", password: "password123", role: "editor" };

/** The base site with a signed-in admin. */
const site = () => withAdmin(defineCms(base));

/** An instance with a signed-in admin and a signed-in editor, each with a client. */
async function users() {
  const env = await site();
  await env.create(ed);
  const editor = setup(env.cms);
  await editor.client.signIn(ed);
  return { ...env, editor };
}

describe("the two key configurations", () => {
  it("gives a token the prefix and keeps it out of the API keys", async () => {
    const { client } = await site();
    const { id, token } = await client.agentTokens.create({ name: "Agent", expiresIn: 30 * DAY });

    expect(token.startsWith(AGENT_TOKEN_PREFIX)).toBe(true);
    expect(await client.apiKeys.list()).toEqual([]);
    await expect(client.apiKeys.revoke(id)).rejects.toMatchObject({ status: 404 });
    await expect(client.apiKeys.roll(id)).rejects.toMatchObject({ status: 404 });
    await expect(client.apiKeys.delete(id)).rejects.toMatchObject({ status: 404 });
  });

  it("answers 401 to a token in the API key header", async () => {
    const { cms, client } = await site();
    const { token } = await client.agentTokens.create({ name: "Agent", expiresIn: 30 * DAY });
    const res = await cms.fetch(
      new Request(`${origin}/_tenon/posts`, { headers: { "x-api-key": token } }),
    );
    expect(res.status).toBe(401);
  });

  it("makes no session from a token on better-auth's own routes", async () => {
    const { cms, client } = await site();
    const { token } = await client.agentTokens.create({ name: "Agent", expiresIn: 30 * DAY });
    const kinds: Record<string, string>[] = [
      { "x-api-key": token },
      { authorization: `Bearer ${token}` },
    ];
    for (const headers of kinds) {
      const res = await cms.fetch(new Request(`${origin}/_tenon/auth/get-session`, { headers }));
      expect(await res.json()).toBeNull();
    }
  });
});

describe("agent tokens", () => {
  it("creates a token for the caller and shows the secret once", async () => {
    const { client } = await site();
    const created = await client.agentTokens.create({ name: "Claude Code", expiresIn: 30 * DAY });

    expect(created).toMatchObject({ name: "Claude Code", user: { email: "a@b.co" } });
    expect(created.start).toBe(created.token.slice(0, created.start!.length));
    expect(Date.parse(created.expiresAt)).toBeGreaterThan(Date.now() + 29 * DAY * 1000);
    const [listed] = await client.agentTokens.list();
    expect(listed).toMatchObject({ id: created.id, name: "Claude Code", lastUsedAt: null });
    expect(listed).not.toHaveProperty("token");
  });

  it.each([
    [{ name: "", expiresIn: 30 * DAY }, "name"],
    [{ name: "x".repeat(33), expiresIn: 30 * DAY }, "name"],
    [{ name: "A" }, "expiresIn"],
    [{ name: "A", expiresIn: 31 * DAY }, "expiresIn"],
  ])("refuses %j", async (data, field) => {
    const { client } = await site();
    await expect(client.agentTokens.create(data as never)).rejects.toMatchObject({
      status: 400,
      body: { errors: { [field]: expect.anything() } },
    });
    expect(await client.agentTokens.list()).toEqual([]);
  });

  it("lists only the caller's tokens, and every token for an admin who asks", async () => {
    const { client, editor } = await users();
    await client.agentTokens.create({ name: "Mine", expiresIn: 30 * DAY });
    await editor.client.agentTokens.create({ name: "Ed's", expiresIn: 30 * DAY });

    expect((await editor.client.agentTokens.list()).map((t) => t.name)).toEqual(["Ed's"]);
    expect((await client.agentTokens.list()).map((t) => t.name)).toEqual(["Mine"]);
    const all = await client.agentTokens.list({ all: true });
    expect(all.map((t) => t.name).sort()).toEqual(["Ed's", "Mine"]);
    expect(all.find((t) => t.name === "Ed's")!.user).toMatchObject({ email: ed.email });
    await expect(editor.client.agentTokens.list({ all: true })).rejects.toMatchObject({
      status: 403,
    });
  });

  it("lets a user revoke their own token and an admin every token", async () => {
    const { client, editor } = await users();
    const mine = await client.agentTokens.create({ name: "Mine", expiresIn: 30 * DAY });
    const eds = await editor.client.agentTokens.create({ name: "Ed's", expiresIn: 30 * DAY });
    const own = await editor.client.agentTokens.create({ name: "Own", expiresIn: 30 * DAY });

    await expect(editor.client.agentTokens.revoke(mine.id)).rejects.toMatchObject({ status: 404 });
    await expect(client.agentTokens.revoke("missing")).rejects.toMatchObject({ status: 404 });
    await editor.client.agentTokens.revoke(own.id);
    await client.agentTokens.revoke(eds.id);
    expect(await editor.client.agentTokens.list()).toEqual([]);
    expect((await client.agentTokens.list()).map((t) => t.name)).toEqual(["Mine"]);
  });

  it("does not revoke an API key through the token route", async () => {
    const { client } = await site();
    const key = await client.apiKeys.create({ name: "K", permissions: { schema: ["read"] } });
    await expect(client.agentTokens.revoke(key.id)).rejects.toMatchObject({ status: 404 });
    expect(await client.apiKeys.list()).toHaveLength(1);
  });

  it("refuses an API key on the token routes", async () => {
    const { cms, client } = await site();
    const { key } = await client.apiKeys.create({ name: "K", permissions: { schema: ["read"] } });
    const res = await cms.fetch(
      new Request(`${origin}/_tenon/agent-tokens`, { headers: { "x-api-key": key } }),
    );
    expect(res.status).toBe(403);
  });

  it("deletes a user's tokens with the user", async () => {
    const { cms, client, editor } = await users();
    await editor.client.agentTokens.create({ name: "Ed's", expiresIn: 30 * DAY });
    await cms.users.remove(ed.email);
    expect(await client.agentTokens.list({ all: true })).toEqual([]);
  });

  it("has no token routes with mcp: false", async () => {
    const { client } = await withAdmin(defineCms({ ...base, mcp: false }));
    await expect(client.agentTokens.list()).rejects.toMatchObject({ status: 404 });
  });
});

describe("a token on /mcp", () => {
  const guarded = () =>
    defineCms({
      ...base,
      collections: {
        ...base.collections,
        pages: { fields: { title: { type: "text" } }, access: { create: ["admin"] } },
      },
    });

  /** An editor with a token, on a site where only admins create pages. */
  async function editorToken() {
    const env = await withAdmin(guarded());
    const user = await env.create(ed);
    const editor = setup(env.cms);
    await editor.client.signIn(ed);
    const { token } = await editor.client.agentTokens.create({ name: "A", expiresIn: 30 * DAY });
    const createPage = async () => {
      const mcp = await connect(env.cms, token);
      const result = await mcp.callTool({
        name: "create_document",
        arguments: { collection: "pages", data: { title: "X" } },
      });
      return result.isError === true;
    };
    return { ...env, user, token, createPage };
  }

  it("acts as its user", async () => {
    const { cms, client, me } = await site();
    const { token } = await client.agentTokens.create({ name: "A", expiresIn: 30 * DAY });
    const mcp = await connect(cms, token);

    const result = await mcp.callTool({
      name: "create_document",
      arguments: { collection: "posts", data: { title: "Hello" } },
    });
    expect(result.isError).not.toBe(true);
    const [created] = await cms.find("posts");
    expect(created).toMatchObject({ title: "Hello", createdBy: me.id });
    const [listed] = await client.agentTokens.list();
    expect(listed!.lastUsedAt).not.toBeNull();
  });

  it("answers 401 to an unknown, a revoked and an expired token", async () => {
    const { cms, client } = await site();
    expect((await listTools(cms, `${AGENT_TOKEN_PREFIX}${"x".repeat(64)}`)).status).toBe(401);

    const revoked = await client.agentTokens.create({ name: "R", expiresIn: 30 * DAY });
    await client.agentTokens.revoke(revoked.id);
    expect((await listTools(cms, revoked.token)).status).toBe(401);

    const expiring = await client.agentTokens.create({ name: "E", expiresIn: 30 * DAY });
    expect((await listTools(cms, expiring.token)).status).toBe(200);
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    vi.setSystemTime(Date.now() + 31 * DAY * 1000);
    expect((await listTools(cms, expiring.token)).status).toBe(401);
  });

  it("counts a role change and a deactivation at the next request", async () => {
    const { cms, fetch, user, token, createPage } = await editorToken();
    expect(await createPage()).toBe(true);

    await post(fetch, "/auth/admin/set-role", { userId: user.id, role: "admin" });
    expect(await createPage()).toBe(false);
    expect(await cms.find("pages")).toHaveLength(1);

    await cms.users.deactivate(ed.email);
    expect((await listTools(cms, token)).status).toBe(401);
  });

  it("answers 401 for the token of a deleted user", async () => {
    const { cms, token } = await editorToken();
    expect((await listTools(cms, token)).status).toBe(200);
    await cms.users.remove(ed.email);
    expect((await listTools(cms, token)).status).toBe(401);
  });

  it.each([
    ["a protected route", "GET", "/schema"],
    ["a content read", "GET", "/posts"],
    ["a content write", "POST", "/posts"],
    ["the token routes", "POST", "/agent-tokens"],
  ])("answers 403 on %s", async (_name, method, path) => {
    const { cms, client } = await site();
    const { token } = await client.agentTokens.create({ name: "A", expiresIn: 30 * DAY });
    const res = await bearer(cms, token)(`${origin}/_tenon${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body:
        method === "POST" ? JSON.stringify({ title: "X", name: "B", expiresIn: 30 * DAY }) : null,
    });
    expect(res.status).toBe(403);
    expect(await cms.find("posts")).toHaveLength(0);
    expect(await client.agentTokens.list()).toHaveLength(1);
  });

  it("answers 403 without a lookup, also for a token that is not valid", async () => {
    const { cms } = await site();
    const res = await bearer(
      cms,
      `${AGENT_TOKEN_PREFIX}${"x".repeat(64)}`,
    )(`${origin}/_tenon/posts`);
    expect(res.status).toBe(403);
  });

  it("refuses a token in cms.withSession()", async () => {
    const { cms, client } = await site();
    const { token } = await client.agentTokens.create({ name: "A", expiresIn: 30 * DAY });
    const page = new Request(`${origin}/blog`, { headers: { authorization: `Bearer ${token}` } });
    await expect(cms.withSession(page)).rejects.toMatchObject({ status: 403 });
  });

  it("refuses a token on a media file with a read rule, and ignores it on a public file", async () => {
    for (const [media, status] of [
      [{ access: { read: () => true } }, 403],
      [{}, 200],
    ] as const) {
      const env = withMedia(media);
      await env.client.signUp(admin);
      const { token } = await env.client.agentTokens.create({ name: "A", expiresIn: 30 * DAY });
      const file = await env.cms.media.upload(png, { filename: "dot.png", mimeType: "image/png" });
      const res = await bearer(env.cms, token)(`${origin}${file.url}`);
      expect(res.status).toBe(status);
    }
  });
});
