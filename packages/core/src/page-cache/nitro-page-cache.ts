import { consola } from "consola";
import { pageCacheOf } from "../cms/create-cms.ts";
import { PAGE_CACHE_HEADER, storePage, type RenderedPage } from "./page-cache.ts";
import type { PageStore } from "./stores.ts";

type HeaderValue = RenderedPage["headers"][string];

/** The part of an h3 event that {@link nitroPageCache} uses. `tenonPageKey` is the key of `lookupPage()`. */
type PageEvent = {
  context: { tenonPageKey?: string };
  node: {
    res: { getHeader(name: string): HeaderValue; setHeader(name: string, value: string): unknown };
  };
  waitUntil(promise: Promise<unknown>): void;
};

/** The response that Nitro's `render:response` hook passes. */
type RenderResponse = {
  body?: unknown;
  statusCode?: number;
  headers?: RenderedPage["headers"];
};

/** The part of Nitro's app that {@link nitroPageCache} uses. */
type NitroApp = {
  hooks: {
    hook(
      name: "render:response",
      listener: (response: RenderResponse, context: { event: PageEvent }) => void,
    ): unknown;
    hook(
      name: "beforeResponse",
      listener: (event: PageEvent, response: { body?: unknown }) => void,
    ): unknown;
  };
};

/**
 * The Nitro plugin of the page cache, for Nuxt. It stores each rendered page whose request got a key from
 * `lookupPage()`, after the response went out, and marks it with `x-tenon-cache: MISS`. Every other HTML answer
 * that is no stored page gets `BYPASS`, also the admin and a server route. Without `cache` it does nothing.
 * Nuxt leaves `set-cookie` out of the hook's headers, so it is read from the event.
 * @param cms The instance that `defineCms()` returns.
 */
export function nitroPageCache(cms: object, store?: PageStore) {
  return (nitroApp: NitroApp): void => {
    if (!pageCacheOf(cms)) return;

    nitroApp.hooks.hook("render:response", (response, { event }) => {
      const key = event.context.tenonPageKey;
      if (!key || typeof response.body !== "string") return;
      const page = {
        status: response.statusCode ?? 200,
        headers: { ...response.headers, "set-cookie": event.node.res.getHeader("set-cookie") },
        body: response.body,
      };
      const stored = storePage(key, page, cms, store);
      if (!stored) return;

      response.headers ??= {};
      response.headers[PAGE_CACHE_HEADER] = "MISS";
      event.waitUntil(stored.catch((error: unknown) => consola.withTag("tenon").error(error)));
    });

    // Nuxt puts the headers of `render:response` on the event before this hook runs.
    nitroApp.hooks.hook("beforeResponse", (event, { body }) => {
      const { res } = event.node;
      if (isUnmarkedHtml(body, res)) res.setHeader(PAGE_CACHE_HEADER, "BYPASS");
    });
  };
}

/** Whether Nitro is about to send HTML without `x-tenon-cache`. h3 sends a string as HTML unless a type is set. */
function isUnmarkedHtml(body: unknown, res: PageEvent["node"]["res"]): boolean {
  const own = body instanceof Response ? body.headers : undefined;
  if (own?.has(PAGE_CACHE_HEADER) || res.getHeader(PAGE_CACHE_HEADER)) return false;

  const fallback = typeof body === "string" ? "text/html" : "";
  const type = own?.get("content-type") ?? res.getHeader("content-type") ?? fallback;
  return String(type).startsWith("text/html");
}
