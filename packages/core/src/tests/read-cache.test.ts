import { describe, expect, it } from "vitest";
import { defineCms } from "../index.ts";
import { fastAuth, origin, post, testDatabase, withAdmin } from "./setup.ts";

const SHARED = "public, max-age=0, must-revalidate";
const PRIVATE = "private, no-store";

let reads = 0;

const make = (cache?: { maxAge: number }, extra: object = {}) =>
  defineCms({
    collections: {
      posts: {
        fields: { title: { type: "text", required: true } },
        hooks: { beforeRead: [() => void reads++] },
      },
      members: { fields: { name: { type: "text" } }, access: { read: () => true } },
      open: { fields: { name: { type: "text" } }, access: { read: true } },
    },
    globals: {
      site: { fields: { name: { type: "text" } } },
      team: { fields: { name: { type: "text" } }, access: { read: () => true } },
    },
    media: false,
    settings: false,
    database: testDatabase(),
    secret: "x".repeat(32),
    auth: fastAuth,
    cache,
    ...extra,
  });

/** An instance with one published post, and `cacheControl(path, headers)` of a request without cookies. */
async function seeded(cache?: { maxAge: number }) {
  const cms = make(cache);
  const post = await cms.create("posts", { title: "Hello" });
  const member = await cms.create("members", { name: "Ann" });
  await cms.setGlobal("site", { name: "Tenon" });
  const read = (path: string, headers: Record<string, string> = {}) =>
    cms.fetch(new Request(`${origin}/_tenon${path}`, { headers }));
  const cacheControl = async (path: string, headers?: Record<string, string>) =>
    (await read(path, headers)).headers.get("cache-control");
  return { cms, post, member, read, cacheControl };
}

describe("Cache-Control of content reads", () => {
  it("lets a cache keep a published read of a visitor, but check it on every use", async () => {
    const { post, read, cacheControl } = await seeded();

    for (const path of [
      "/collections/posts",
      "/collections/posts/count",
      `/collections/posts/${post.id}`,
      "/collections/open",
      "/globals/site",
    ]) {
      const response = await read(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("cache-control"), path).toBe(SHARED);
    }
    expect(await cacheControl("/collections/posts", { cookie: "theme=dark" })).toBe(SHARED);
  });

  it("keeps the read of a signed-in user out of every cache", async () => {
    const env = await withAdmin(make());

    const list = await env.fetch(`${origin}/_tenon/collections/posts`);
    const global = await env.fetch(`${origin}/_tenon/globals/site`);

    expect(list.headers.get("cache-control")).toBe(PRIVATE);
    expect(global.headers.get("cache-control")).toBe(PRIVATE);
  });

  it("keeps a read with an API key out of every cache", async () => {
    const env = await withAdmin(make());
    const created = await post(env.fetch, "/api-keys", {
      name: "Read",
      permissions: { "collection:posts": ["read"] },
    });
    const { key } = (await created.json()) as { key: string };

    const response = await env.cms.fetch(
      new Request(`${origin}/_tenon/collections/posts`, { headers: { "x-api-key": key } }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(PRIVATE);
  });

  it("keeps a read out of every cache when the request names a caller or a perspective", async () => {
    const { cacheControl } = await seeded();

    const requests: Record<string, string>[] = [
      { cookie: "tenon-preview=drafts" },
      { cookie: "better-auth.session_token=expired" },
      { cookie: "__Secure-better-auth.session_token=expired" },
      { cookie: "tenon-session=1" },
      { authorization: "Bearer nope" },
    ];

    for (const headers of requests)
      expect(await cacheControl("/collections/posts", headers), JSON.stringify(headers)).toBe(
        PRIVATE,
      );
  });

  it("keeps a read of a target with a read rule out of every cache", async () => {
    const { member, read } = await seeded();

    for (const path of [
      "/collections/members",
      `/collections/members/${member.id}`,
      "/globals/team",
    ]) {
      const response = await read(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("cache-control"), path).toBe(PRIVATE);
    }
  });

  it("keeps an answer that is not a 200 out of every cache", async () => {
    const { read } = await seeded();

    for (const [path, status] of [
      ["/collections/posts/missing", 404],
      ["/collections/nope", 404],
      ["/collections/posts?limit=0", 400],
    ] as const) {
      const response = await read(path);
      expect(response.status, path).toBe(status);
      expect(response.headers.get("cache-control"), path).toBe(PRIVATE);
    }
  });

  it("leaves the answer of a write as it is", async () => {
    const env = await withAdmin(make());

    const created = await post(env.fetch, "/collections/posts", { title: "New" });

    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBeNull();
  });
});

describe("Cache-Control of the other reads", () => {
  it("keeps every other answer of a visitor out of every cache", async () => {
    const { cms } = await seeded();

    for (const path of [
      "/_tenon/localization",
      "/_tenon/admin-brand",
      "/_tenon/auth/get-session",
      "/_tenon/schema",
      "/_tenon/nope",
      "/sitemap.xml",
      "/robots.txt",
      "/llms.txt",
    ]) {
      const response = await cms.fetch(new Request(`${origin}${path}`));
      expect(response.headers.get("cache-control"), path).toMatch(/\bno-store\b/);
    }
  });

  it("keeps the answers of a signed-in user out of every cache", async () => {
    const env = await withAdmin(make());

    for (const path of ["/schema", "/auth/get-session", "/localization"]) {
      const response = await env.fetch(`${origin}/_tenon${path}`);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("cache-control"), path).toMatch(/\bno-store\b/);
    }
  });

  it("keeps the header a route sets itself", async () => {
    const { read } = await seeded();

    const response = await read("/content-version");

    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("ETag of content reads", () => {
  it("sends a weak ETag on a shared read only with the cache option", async () => {
    const withCache = await seeded({ maxAge: 60 });
    const without = await seeded();

    expect((await withCache.read("/collections/posts")).headers.get("etag")).toMatch(/^W\/".+"$/);
    expect((await withCache.read("/globals/site")).headers.get("etag")).toMatch(/^W\/".+"$/);
    expect((await without.read("/collections/posts")).headers.get("etag")).toBeNull();
  });

  it("answers a matching If-None-Match with 304 before the read", async () => {
    const { read } = await seeded({ maxAge: 60 });
    const etag = (await read("/collections/posts")).headers.get("etag")!;
    const before = reads;

    const response = await read("/collections/posts", { "if-none-match": etag });

    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe(etag);
    expect(response.headers.get("cache-control")).toBe(SHARED);
    expect(reads).toBe(before);
  });

  it("answers a 304 to a page on the site's origin with the CORS headers", async () => {
    const site = "https://www.example.com";
    const cms = make({ maxAge: 60 }, { site: { url: site } });
    const read = (headers: Record<string, string>) =>
      cms.fetch(new Request(`${origin}/_tenon/collections/posts`, { headers }));
    const etag = (await read({ origin: site })).headers.get("etag")!;

    const response = await read({ origin: site, "if-none-match": etag });

    expect(response.status).toBe(304);
    expect(response.headers.get("access-control-allow-origin")).toBe(site);
  });

  it("answers 200 with a new ETag after a publish", async () => {
    const { cms, read } = await seeded({ maxAge: 60 });
    const etag = (await read("/collections/posts")).headers.get("etag")!;

    await cms.create("posts", { title: "Second" });
    const response = await read("/collections/posts", { "if-none-match": etag });

    expect(response.status).toBe(200);
    expect(response.headers.get("etag")).not.toBe(etag);
  });

  it("never answers 304 to a request that names a caller or a perspective", async () => {
    const { read } = await seeded({ maxAge: 60 });
    const etag = (await read("/collections/posts")).headers.get("etag")!;

    const requests: Record<string, string>[] = [
      { cookie: "tenon-preview=drafts" },
      { cookie: "better-auth.session_token=expired" },
      { authorization: "Bearer nope" },
    ];
    for (const headers of requests) {
      const response = await read("/collections/posts", { ...headers, "if-none-match": etag });
      expect(response.status, JSON.stringify(headers)).not.toBe(304);
      expect(response.headers.get("etag"), JSON.stringify(headers)).toBeNull();
    }
  });

  it("never answers 304 to a session or an API key", async () => {
    const env = await withAdmin(make({ maxAge: 60 }));
    const visitor = await env.cms.fetch(new Request(`${origin}/_tenon/collections/posts`));
    const etag = visitor.headers.get("etag")!;
    const created = await post(env.fetch, "/api-keys", {
      name: "Read",
      permissions: { "collection:posts": ["read"] },
    });
    const { key } = (await created.json()) as { key: string };

    const session = await env.fetch(`${origin}/_tenon/collections/posts`, {
      headers: { "if-none-match": etag },
    });
    const apiKey = await env.cms.fetch(
      new Request(`${origin}/_tenon/collections/posts`, {
        headers: { "x-api-key": key, "if-none-match": etag },
      }),
    );

    expect(etag).toMatch(/^W\//);
    for (const response of [session, apiKey]) {
      expect(response.status).toBe(200);
      expect(response.headers.get("etag")).toBeNull();
    }
  });

  it("sends no ETag and no 304 for a target with a read rule", async () => {
    const { member, read } = await seeded({ maxAge: 60 });
    const etag = (await read("/collections/posts")).headers.get("etag")!;

    for (const path of ["/collections/members", `/collections/members/${member.id}`]) {
      const response = await read(path, { "if-none-match": etag });
      expect(response.status, path).toBe(200);
      expect(response.headers.get("etag"), path).toBeNull();
    }
  });
});
