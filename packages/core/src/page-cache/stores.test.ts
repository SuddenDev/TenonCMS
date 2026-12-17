import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryStore } from "./memory-store.ts";
import { cacheApiStore, hostWaitUntil, vercelStore } from "./stores.ts";

const page = (body: string, headers: [string, string][] = [["content-type", "text/html"]]) => ({
  headers,
  body,
});

describe("memoryStore", () => {
  it("gives a page back until its lifetime ends", async () => {
    let now = 1_000;
    const store = memoryStore(1024, () => now);
    await store.set("a", page("<p>a</p>"), 60);

    now += 59_999;
    expect(await store.get("a")).toEqual(page("<p>a</p>"));
    now += 1;
    expect(await store.get("a")).toBeUndefined();
  });

  it("drops the page that was read longest ago when it is full", async () => {
    // Each page takes 20 bytes, so two fit.
    const store = memoryStore(40);
    await store.set("a", page("a".repeat(10)), 60);
    await store.set("b", page("b".repeat(10)), 60);
    await store.get("a");
    await store.set("c", page("c".repeat(10)), 60);

    expect(await store.get("b")).toBeUndefined();
    expect(await store.get("a")).toBeDefined();
    expect(await store.get("c")).toBeDefined();
  });

  it("keeps no page that is larger than the store, and replaces a page under the same key", async () => {
    const store = memoryStore(40);
    await store.set("big", page("x".repeat(21)), 60);
    await store.set("a", page("old"), 60);
    await store.set("a", page("new"), 60);

    expect(await store.get("big")).toBeUndefined();
    expect((await store.get("a"))!.body).toBe("new");
  });
});

describe("cacheApiStore", () => {
  function webCache() {
    const entries = new Map<string, Response>();
    return {
      entries,
      match: async (key: string) => entries.get(key)?.clone(),
      put: async (key: string, response: Response) => void entries.set(key, response),
    };
  }

  it("stores the lifetime as `s-maxage` and gives the page's own Cache-Control back", async () => {
    const cache = webCache();
    const store = cacheApiStore(async () => cache);
    const key = "https://site.test/about?k=1";

    await store.set(key, page("<p>a</p>", [["cache-control", "public, max-age=60"]]), 600);
    await store.set(`${key}2`, page("<p>b</p>"), 600);

    expect(cache.entries.get(key)!.headers.get("cache-control")).toBe("public, s-maxage=600");
    expect(Object.fromEntries((await store.get(key))!.headers)).toMatchObject({
      "cache-control": "public, max-age=60",
    });
    const plain = (await store.get(`${key}2`))!;
    expect(plain.body).toBe("<p>b</p>");
    expect(Object.fromEntries(plain.headers)).not.toHaveProperty("cache-control");
    expect(await store.get("https://site.test/none")).toBeUndefined();
  });

  it("leaves out the status header that the Cloudflare cache adds to a match", async () => {
    const cache = webCache();
    const store = cacheApiStore(async () => cache);
    const key = "https://site.test/about?k=1";
    await store.set(key, page("<p>a</p>"), 600);
    cache.entries.get(key)!.headers.set("cf-cache-status", "HIT");

    expect(Object.fromEntries((await store.get(key))!.headers)).not.toHaveProperty(
      "cf-cache-status",
    );
  });
});

describe("vercelStore", () => {
  function runtimeCache() {
    const entries = new Map<string, unknown>();
    const ttls: number[] = [];
    return {
      entries,
      ttls,
      get: async (key: string) => entries.get(key) ?? null,
      set: async (key: string, value: unknown, options: { ttl: number }) => {
        entries.set(key, value);
        ttls.push(options.ttl);
      },
    };
  }

  it("keeps a page for `maxAge` seconds under a short key", async () => {
    const cache = runtimeCache();
    const store = vercelStore(cache);
    const key = `https://site.test/${"long/".repeat(200)}`;

    await store.set(key, page("<p>a</p>"), 600);

    expect(await store.get(key)).toEqual(page("<p>a</p>"));
    expect(await store.get("https://site.test/other")).toBeUndefined();
    expect(cache.ttls).toEqual([600]);
    expect([...cache.entries.keys()][0]!.length).toBeLessThan(100);
  });

  it("gives no page of another key that got the same entry", async () => {
    const cache = runtimeCache();
    const store = vercelStore(cache);
    await store.set("https://site.test/a", page("<p>a</p>"), 600);
    const [hash] = [...cache.entries.keys()];
    cache.entries.set(hash!, { key: "https://site.test/b", ...page("<p>b</p>") });

    expect(await store.get("https://site.test/a")).toBeUndefined();
  });
});

describe("hostWaitUntil", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("hands the work to Vercel, lets a server process run, and gives nothing on an edge host", () => {
    const work = Promise.resolve();
    expect(() => hostWaitUntil()!(work)).not.toThrow();

    vi.stubGlobal("caches", {});
    expect(hostWaitUntil()).toBeUndefined();

    const waitUntil = vi.fn();
    const symbol = Symbol.for("@vercel/request-context");
    vi.stubGlobal(symbol as unknown as string, { get: () => ({ waitUntil }) });
    hostWaitUntil()!(work);
    expect(waitUntil).toHaveBeenCalledWith(work);
  });
});
