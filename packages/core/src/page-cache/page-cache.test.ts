import { afterEach, describe, expect, it, vi } from "vitest";
import { defineCms } from "../index.ts";
import { durableObject } from "../integrations/cloudflare/index.ts";
import type { CacheOptions } from "./config.ts";
import { memoryStore } from "./memory-store.ts";
import { lookupPage, storePage } from "./page-cache.ts";

const html = { status: 200, headers: { "content-type": "text/html" }, body: "<h1>Hi</h1>" };

const makeCms = (cache: CacheOptions | null = { maxAge: 600 }, extra: object = {}) =>
  defineCms({
    collections: { posts: { fields: { title: { type: "text" } } } },
    database: durableObject(),
    secret: "x".repeat(32),
    cache: cache ?? undefined,
    ...extra,
  });

/** A CMS that answers the content version and counts the requests. */
function makeApi(version = "v1") {
  const api = {
    version,
    calls: 0,
    fetch: async (request: Request) => {
      api.calls++;
      if (!request.url.endsWith("/_tenon/content-version"))
        return new Response(null, { status: 404 });
      return Response.json({ version: api.version });
    },
  };
  return api;
}

const page = (path = "/about", headers: Record<string, string> = {}, method = "GET") =>
  new Request(`https://site.test${path}`, { method, headers });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("lookupPage", () => {
  it("skips the cache for requests that are not anonymous page reads", async () => {
    const cms = makeCms();
    const api = makeApi();
    const store = memoryStore();

    for (const request of [
      page("/about", {}, "POST"),
      page("/_tenon/collections/posts"),
      page("/admin"),
      page("/admin/collections/posts"),
      page("/assets/app.js"),
      page("/feed.xml"),
      page("/about", { authorization: "Bearer token" }),
      page("/about", { "x-api-key": "key" }),
      page("/about", { cookie: "theme=dark; tenon-session=1" }),
      page("/about", { cookie: "tenon-preview=drafts" }),
      page("/about", { cookie: "better-auth.session_token=abc" }),
      page("/about", { cookie: "__Secure-better-auth.session_token=abc" }),
    ])
      expect(
        await lookupPage(request, cms, api, { store }),
        `${request.method} ${request.url}`,
      ).toEqual({});
    expect(api.calls).toBe(0);
  });

  it("looks up a visitor with other cookies, an `.html` path and a path that only starts like the admin's", async () => {
    const cms = makeCms();
    const store = memoryStore();

    for (const request of [
      page("/about", { cookie: "theme=dark" }),
      page("/about.html"),
      page("/administration"),
    ])
      expect(await lookupPage(request, cms, makeApi(), { store })).toEqual({
        key: expect.any(String),
      });
  });

  it("skips the cache without `cache`, and in development", async () => {
    const store = memoryStore();

    expect(await lookupPage(page(), makeCms(null), makeApi(), { store })).toEqual({});
    vi.stubEnv("NODE_ENV", "development");
    expect(await lookupPage(page(), makeCms(), makeApi(), { store })).toEqual({});
  });

  it("serves a stored page as a hit, with the headers of the page", async () => {
    const cms = makeCms();
    const api = makeApi();
    const store = memoryStore();
    const own = { ...html, headers: { ...html.headers, "cache-control": "public, max-age=60" } };

    const miss = await lookupPage(page(), cms, api, { store });
    await storePage(miss.key!, own, cms, store);
    const hit = await lookupPage(page(), cms, api, { store });

    expect(miss.response).toBeUndefined();
    expect(hit.response!.status).toBe(200);
    expect(await hit.response!.text()).toBe("<h1>Hi</h1>");
    expect(hit.response!.headers.get("content-type")).toBe("text/html");
    expect(hit.response!.headers.get("cache-control")).toBe("public, max-age=60");
    expect(hit.response!.headers.get("x-tenon-cache")).toBe("HIT");
  });

  it("keeps a hit of a page without `Cache-Control` out of every shared cache", async () => {
    const cms = makeCms();
    const api = makeApi();
    const store = memoryStore();

    const miss = await lookupPage(page(), cms, api, { store });
    await storePage(miss.key!, html, cms, store);
    const hit = await lookupPage(page(), cms, api, { store });

    expect(hit.response!.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("misses after the content version, the build or the URL changes", async () => {
    const cms = makeCms();
    const api = makeApi();
    const store = memoryStore();
    const { key } = await lookupPage(page(), cms, api, { store, build: "b1" });
    await storePage(key!, html, cms, store);

    const otherUrl = await lookupPage(page("/about?page=2"), cms, api, { store, build: "b1" });
    const otherBuild = await lookupPage(page(), cms, api, { store, build: "b2" });
    api.version = "v2";
    const otherVersion = await lookupPage(page(), makeCms(), api, { store, build: "b1" });

    for (const lookup of [otherUrl, otherBuild, otherVersion]) {
      expect(lookup.response).toBeUndefined();
      expect(lookup.key).not.toBe(key);
    }
  });

  it("keeps a URL apart from the same URL with the parameter of the key", async () => {
    const cms = makeCms();
    const api = makeApi();
    const store = memoryStore();
    const lookup = (path: string) => lookupPage(page(path), cms, api, { store, build: "b1" });

    for (const path of ["/about?tenon-page=x", "/about?tenon-page=b1.v1"]) {
      const { key } = await lookup(path);
      await storePage(key!, html, cms, store);
      expect((await lookup(path)).response, path).toBeDefined();
    }

    expect((await lookup("/about")).response).toBeUndefined();
  });

  it("puts the deployment id of Vercel into the key when no build id is given", async () => {
    const store = memoryStore();
    const plain = await lookupPage(page(), makeCms(), makeApi(), { store });
    vi.stubEnv("VERCEL_DEPLOYMENT_ID", "dpl_1");
    const onVercel = await lookupPage(page(), makeCms(), makeApi(), { store });

    expect(onVercel.key).toContain("dpl_1");
    expect(onVercel.key).not.toBe(plain.key);
  });

  it("asks for the content version once in five seconds", async () => {
    const cms = makeCms();
    const api = makeApi();
    const store = memoryStore();
    const at = (now: number) => lookupPage(page(), cms, api, { store, now });

    const first = await at(1_000);
    api.version = "v2";
    const soon = await at(5_999);
    const later = await at(6_001);

    expect(soon.key).toBe(first.key);
    expect(later.key).not.toBe(first.key);
    expect(api.calls).toBe(2);
  });

  it("counts a store that fails as a miss", async () => {
    const store = {
      get: () => Promise.reject(new Error("store down")),
      set: async () => {},
    };

    expect(await lookupPage(page(), makeCms(), makeApi(), { store })).toEqual({
      key: expect.any(String),
    });
  });

  it("skips the cache when the content version is not answered", async () => {
    const store = memoryStore();
    const down = { fetch: async () => new Response("no", { status: 500 }) };
    const broken = { fetch: () => Promise.reject(new Error("offline")) };

    expect(await lookupPage(page(), makeCms(), down, { store })).toEqual({});
    expect(await lookupPage(page(), makeCms(), broken, { store })).toEqual({});
  });
});

describe("a content version that is slow to arrive", () => {
  /** A CMS object that sleeps: it answers the version only once `wake()` runs. */
  function sleepingApi(version: string) {
    const awake = Promise.withResolvers<void>();
    return {
      wake: () => awake.resolve(),
      fetch: () => awake.promise.then(() => Response.json({ version })),
    };
  }

  /** Collects what a request leaves to run after its answer. */
  function background() {
    const work: Promise<unknown>[] = [];
    return { waitUntil: (p: Promise<unknown>) => void work.push(p), done: () => Promise.all(work) };
  }

  /** A store that holds `/about` under the version `v1`, as an earlier process left it. */
  async function storedPage(store = memoryStore()) {
    const cms = makeCms();
    const { waitUntil, done } = background();
    const { key } = await lookupPage(page(), cms, makeApi("v1"), { store, now: 0, waitUntil });
    await storePage(key!, html, cms, store);
    await done();
    return { cms, store };
  }

  it("serves the stored page without the answer, also in a new process", async () => {
    const { cms, store } = await storedPage();
    const asleep = sleepingApi("v1");
    const { waitUntil } = background();

    for (const instance of [cms, makeCms()]) {
      const hit = await lookupPage(page(), instance, asleep, { store, now: 60_000, waitUntil });
      expect(hit.response?.headers.get("x-tenon-cache")).toBe("HIT");
    }
  });

  it("renders again once the new version arrived in the background", async () => {
    const { store } = await storedPage();
    const cms = makeCms();
    const asleep = sleepingApi("v2");
    const { waitUntil, done } = background();
    const lookup = () => lookupPage(page(), cms, asleep, { store, now: 60_000, waitUntil });

    expect((await lookup()).response).toBeDefined();
    asleep.wake();
    await done();

    expect((await lookup()).response).toBeUndefined();
    const otherProcess = await lookupPage(page(), makeCms(), sleepingApi("v2"), {
      store,
      waitUntil,
    });
    expect(otherProcess.response).toBeUndefined();
  });

  it("uses an answer that arrives at once, so a publish shows on the next request", async () => {
    const { cms, store } = await storedPage();
    const { waitUntil } = background();

    const next = await lookupPage(page(), cms, makeApi("v2"), { store, now: 60_000, waitUntil });

    expect(next.response).toBeUndefined();
  });

  it("waits for the answer on a host that MAY stop work after the response", async () => {
    const { cms, store } = await storedPage();
    vi.stubGlobal("caches", {});
    const asleep = sleepingApi("v2");

    const lookup = lookupPage(page(), cms, asleep, { store, now: 60_000 });
    setTimeout(asleep.wake, 100);

    expect((await lookup).response).toBeUndefined();
  });

  it("skips the cache after the background read failed", async () => {
    const { cms, store } = await storedPage();
    const { waitUntil, done } = background();
    const failing = {
      fetch: () =>
        new Promise<Response>((_, fail) => setTimeout(() => fail(new Error("down")), 80)),
    };
    const lookup = () => lookupPage(page(), cms, failing, { store, now: 60_000, waitUntil });

    expect((await lookup()).response).toBeDefined();
    await done();

    expect(await lookup()).toEqual({});
  });
});

describe("storePage", () => {
  it("stores no page that is personal, not a plain success or not HTML", async () => {
    const cms = makeCms();
    const store = memoryStore();
    const withHeaders = (headers: Record<string, string | string[]>) => ({
      ...html,
      headers: { ...html.headers, ...headers },
    });

    for (const rendered of [
      { ...html, status: 404 },
      { ...html, status: 302 },
      { ...html, headers: { "content-type": "application/json" } },
      { ...html, headers: {} },
      withHeaders({ "set-cookie": "cart=1" }),
      withHeaders({ "Set-Cookie": ["a=1", "b=2"] }),
      withHeaders({ "cache-control": "private" }),
      withHeaders({ "Cache-Control": "no-store" }),
      withHeaders({ "cache-control": "no-cache" }),
      withHeaders({ vary: "Cookie" }),
      withHeaders({ Vary: "Accept-Encoding, Accept-Language" }),
      withHeaders({ vary: "*" }),
    ])
      expect(storePage("https://site.test/about", rendered, cms, store)).toBeUndefined();
    expect(await store.get("https://site.test/about")).toBeUndefined();
  });

  it("stores a page that only varies by the encoding", async () => {
    const store = memoryStore();
    const rendered = { ...html, headers: { ...html.headers, vary: "Accept-Encoding" } };

    await storePage("https://site.test/about", rendered, makeCms(), store);

    expect(await store.get("https://site.test/about")).toBeDefined();
  });

  it("stores nothing without `cache`", () => {
    expect(
      storePage("https://site.test/about", html, makeCms(null), memoryStore()),
    ).toBeUndefined();
  });

  it("leaves out the headers that describe the bytes of the first response", async () => {
    const cms = makeCms();
    const store = memoryStore();
    const rendered = {
      ...html,
      headers: { ...html.headers, "content-length": "11", "x-tenon-cache": "MISS", "x-own": "1" },
    };

    await storePage("https://site.test/about", rendered, cms, store);

    const stored = Object.fromEntries((await store.get("https://site.test/about"))!.headers);
    expect(stored).toEqual({ "content-type": "text/html", "x-own": "1" });
  });
});

describe("cache option", () => {
  it("refuses a `maxAge` that is not a whole number of seconds above 0", () => {
    for (const maxAge of [0, -1, 1.5, Number.NaN, "60"])
      expect(() => makeCms({ maxAge: maxAge as number }), String(maxAge)).toThrow("cache.maxAge");
    // @ts-expect-error `maxAge` is required.
    expect(() => makeCms({})).toThrow("cache.maxAge");
  });
});
