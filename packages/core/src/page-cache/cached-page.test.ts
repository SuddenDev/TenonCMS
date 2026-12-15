import { describe, expect, it } from "vitest";
import { defineCms } from "../index.ts";
import { fastAuth, testDatabase } from "../tests/setup.ts";
import { cachedPage } from "./cached-page.ts";
import type { CacheOptions } from "./config.ts";
import { memoryStore } from "./memory-store.ts";

const makeCms = (cache: CacheOptions | null = { maxAge: 600 }) =>
  defineCms({
    collections: { posts: { fields: { title: { type: "text", required: true } } } },
    media: false,
    settings: false,
    database: testDatabase(),
    secret: "x".repeat(32),
    auth: fastAuth,
    cache: cache ?? undefined,
  });

const request = (path = "/about", headers: Record<string, string> = {}) =>
  new Request(`https://site.test${path}`, { headers });

/** A site that renders one page and counts the renders, behind the page cache of `cms`. */
function site(cms: object, respond: () => Response = () => html("<h1>Hi</h1>")) {
  const store = memoryStore();
  const state = { renders: 0, now: 1_000 };
  const waited: Promise<unknown>[] = [];
  const visit = async (req = request()) => {
    const response = await cachedPage(
      cms,
      req,
      async () => {
        state.renders++;
        return respond();
      },
      { store, now: state.now, waitUntil: (promise) => void waited.push(promise) },
    );
    const body = await response.text();
    await Promise.all(waited);
    return { body, cache: response.headers.get("x-tenon-cache"), status: response.status };
  };
  const cacheControl = async (req = request()) =>
    (await cachedPage(cms, req, respond, { store, now: state.now })).headers.get("cache-control");
  return { visit, state, cacheControl };
}

const html = (body: string, headers: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html", ...headers } });

describe("cachedPage", () => {
  it("renders a page once and answers the next visitor from the cache", async () => {
    const { visit, state } = site(makeCms());

    const first = await visit();
    const second = await visit();

    expect(first).toEqual({ body: "<h1>Hi</h1>", cache: "MISS", status: 200 });
    expect(second).toEqual({ body: "<h1>Hi</h1>", cache: "HIT", status: 200 });
    expect(state.renders).toBe(1);
  });

  it("renders again once published content changed and the known version is five seconds old", async () => {
    const cms = makeCms();
    const { visit, state } = site(cms);
    await visit();

    await cms.create("posts", { title: "New" });
    const soon = await visit();
    state.now += 5_001;
    const later = await visit();

    expect(soon.cache).toBe("HIT");
    expect(later.cache).toBe("MISS");
    expect(state.renders).toBe(2);
  });

  it("always renders for a signed-in visitor and stores nothing", async () => {
    const { visit, state } = site(makeCms());
    const signedIn = request("/about", { cookie: "tenon-session=1" });

    expect((await visit(signedIn)).cache).toBe("BYPASS");
    expect((await visit(signedIn)).cache).toBe("BYPASS");
    expect((await visit()).cache).toBe("MISS");
    expect(state.renders).toBe(3);
  });

  it("stores no page that forbids caching or is not a 200", async () => {
    for (const respond of [
      () => html("<h1>Mine</h1>", { "cache-control": "private" }),
      () => html("<h1>Cart</h1>", { "set-cookie": "cart=1" }),
      () => html("<h1>Gone</h1>", {}, 404),
    ]) {
      const { visit, state } = site(makeCms(), respond);

      expect((await visit()).cache).toBe("BYPASS");
      expect((await visit()).cache).toBe("BYPASS");
      expect(state.renders).toBe(2);
    }
  });

  it("stores no page while the framework holds a cookie that is not in the headers yet", async () => {
    const cms = makeCms();
    const store = memoryStore();
    const visit = async () =>
      (
        await cachedPage(cms, request(), () => html("<h1>Cart</h1>"), {
          store,
          setsCookie: () => true,
        })
      ).headers.get("x-tenon-cache");

    expect(await visit()).toBe("BYPASS");
    expect(await visit()).toBe("BYPASS");
  });

  it("leaves an answer that is no HTML as it is", async () => {
    const { visit, state } = site(makeCms(), () => Response.json({ ok: true }));

    expect(await visit(request("/api/data"))).toEqual({
      body: '{"ok":true}',
      cache: null,
      status: 200,
    });
    await visit(request("/api/data"));
    expect(state.renders).toBe(2);
  });

  it("keeps a page without `Cache-Control` out of every shared cache, also without `cache`", async () => {
    const signedIn = request("/about", { cookie: "tenon-session=1" });

    for (const cms of [makeCms(), makeCms(null)]) {
      const { cacheControl } = site(cms);

      expect(await cacheControl()).toBe("private, no-cache");
      expect(await cacheControl(), "a second visit").toBe("private, no-cache");
      expect(await cacheControl(signedIn)).toBe("private, no-store");
      expect(await cacheControl(request("/about", { cookie: "tenon-preview=drafts" }))).toBe(
        "private, no-store",
      );
    }
  });

  it("keeps the `Cache-Control` a page sets, and sets none on an answer that is no HTML", async () => {
    for (const cms of [makeCms(), makeCms(null)]) {
      const own = site(cms, () => html("<h1>Hi</h1>", { "cache-control": "public, max-age=60" }));
      const json = site(cms, () => Response.json({ ok: true }));

      expect(await own.cacheControl()).toBe("public, max-age=60");
      expect(await own.cacheControl(), "a second visit").toBe("public, max-age=60");
      expect(await json.cacheControl()).toBeNull();
    }
  });

  it("only renders without `cache`", async () => {
    const { visit, state } = site(makeCms(null));

    expect((await visit()).cache).toBeNull();
    expect((await visit()).cache).toBeNull();
    expect(state.renders).toBe(2);
  });
});
