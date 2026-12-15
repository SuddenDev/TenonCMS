import { describe, expect, it } from "vitest";
import { defineCms } from "../index.ts";
import { durableObject } from "../integrations/cloudflare/index.ts";
import type { CacheOptions } from "./config.ts";
import { memoryStore } from "./memory-store.ts";
import { nitroPageCache } from "./nitro-page-cache.ts";

type Hooks = Parameters<ReturnType<typeof nitroPageCache>>[0]["hooks"];
type Header = string | number | readonly string[] | undefined;
type Sent = { header: Header; cacheControl: Header; store: ReturnType<typeof memoryStore> };

const makeCms = (cache?: CacheOptions) =>
  defineCms({
    collections: { posts: { fields: { title: { type: "text" } } } },
    database: durableObject(),
    secret: "x".repeat(32),
    cache,
  });

/**
 * Runs the plugin for one answer, as Nitro does: `render:response` for a page of Nuxt, whose headers Nuxt puts on
 * the event, then `beforeResponse` for every answer.
 * @param rendered The page of Nuxt's renderer. Without it, the answer comes from another handler.
 */
async function send(
  answer: {
    key?: string;
    body?: unknown;
    setCookie?: string;
    contentType?: string;
    cacheControl?: string;
    cookie?: string;
  },
  rendered = true,
  cms: object = makeCms({ maxAge: 600 }),
): Promise<Sent> {
  const store = memoryStore();
  const listeners: Record<string, (...args: never[]) => void> = {};
  const hook = ((name: string, fn: (...args: never[]) => void) =>
    (listeners[name] = fn)) as Hooks["hook"];
  nitroPageCache(cms, store)({ hooks: { hook } });

  const body = "body" in answer ? answer.body : "<h1>Hi</h1>";
  const sent: Record<string, string | number | readonly string[] | undefined> = {
    "set-cookie": answer.setCookie,
    "content-type": answer.contentType,
    "cache-control": answer.cacheControl,
  };
  const waited: Promise<unknown>[] = [];
  const event = {
    context: { tenonPageKey: answer.key },
    headers: new Headers(answer.cookie ? { cookie: answer.cookie } : {}),
    node: {
      res: {
        getHeader: (name: string) => sent[name],
        setHeader: (name: string, value: string) => void (sent[name] = value),
      },
    },
    waitUntil: (promise: Promise<unknown>) => void waited.push(promise),
  };

  if (rendered) {
    const response = { body, statusCode: 200, headers: { "content-type": "text/html" } };
    (listeners["render:response"] as ((...args: unknown[]) => void) | undefined)?.(response, {
      event,
    });
    Object.assign(sent, response.headers);
  }
  (listeners.beforeResponse as (...args: unknown[]) => void)(event, { body });
  await Promise.all(waited);
  return { store, header: sent["x-tenon-cache"], cacheControl: sent["cache-control"] };
}

describe("nitroPageCache", () => {
  it("stores a rendered page under its key and marks it as a miss", async () => {
    const { store, header } = await send({ key: "https://site.test/about?k=1" });

    expect(header).toBe("MISS");
    expect((await store.get("https://site.test/about?k=1"))!.body).toBe("<h1>Hi</h1>");
  });

  it("stores nothing for a request without a key and marks it as a bypass", async () => {
    const { header } = await send({});

    expect(header).toBe("BYPASS");
  });

  it("marks a page that sets a cookie on the event, or has no string body, as a bypass", async () => {
    for (const sent of [
      await send({ key: "https://site.test/a", setCookie: "cart=1" }),
      await send({ key: "https://site.test/a", body: new Uint8Array(1) }),
    ]) {
      expect(sent.header).toBe("BYPASS");
      expect(await sent.store.get("https://site.test/a")).toBeUndefined();
    }
  });

  it("marks HTML of another handler, such as the admin, as a bypass", async () => {
    const html = new Response("<p>Hi</p>", { headers: { "content-type": "text/html" } });

    expect((await send({ body: "<div id=app></div>" }, false)).header).toBe("BYPASS");
    expect((await send({ body: html }, false)).header).toBe("BYPASS");
  });

  it("leaves an answer that is no HTML, and a stored page, as they are", async () => {
    const json = new Response("{}", { headers: { "content-type": "application/json" } });
    const hit = new Response("<p>Hi</p>", {
      headers: { "content-type": "text/html", "x-tenon-cache": "HIT" },
    });

    expect((await send({ body: json }, false)).header).toBeUndefined();
    expect(
      (await send({ body: "{}", contentType: "application/json" }, false)).header,
    ).toBeUndefined();
    expect((await send({ body: { ok: true } }, false)).header).toBeUndefined();
    expect((await send({ body: hit }, false)).header).toBeUndefined();
  });

  it("listens to nothing without `cache`", () => {
    let hooked = false;
    nitroPageCache(makeCms())({ hooks: { hook: () => (hooked = true) } });

    expect(hooked).toBe(false);
  });
});
