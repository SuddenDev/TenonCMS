import { consola } from "consola";
import { pageCacheOf } from "../cms/create-cms.ts";
import { PAGE_CACHE_HEADER, storePage, type RenderedPage } from "./page-cache.ts";
import { htmlCacheControl } from "./html-cache-control.ts";
import { hostWaitUntil, type PageStore } from "./stores.ts";

type HeaderValue = RenderedPage["headers"][string];

/** The part of an h3 event that {@link nitroPageCache} uses. `tenonPageKey` is the key of `lookupPage()`. */
type PageEvent = {
  path: string;
  context: { tenonPageKey?: string };
  headers: Headers;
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

// Nuxt renders its error page with a 200, in a request of its own to this path below `app.baseURL`.
const ERROR_PAGE = /\/__nuxt_error(\?|$)/;

/**
 * The Nitro plugin of the page cache, for Nuxt. Every HTML answer without a `Cache-Control` gets the one of
 * `htmlCacheControl()`, also the admin and a server route.
 *
 * With `cache`, it also stores each rendered page whose request got a key from `lookupPage()`, after the response
 * went out, and marks it with `x-tenon-cache: MISS`. Every other HTML answer that is no stored page gets `BYPASS`.
 * Nuxt leaves `set-cookie` out of the hook's headers, so it is read from the event, like `cache-control` and `vary`.
 * @param cms The instance that `defineCms()` returns.
 */
export function nitroPageCache(cms: object, store?: PageStore) {
  return (nitroApp: NitroApp): void => {
    const cached = pageCacheOf(cms) !== undefined;

    if (cached)
      nitroApp.hooks.hook("render:response", (response, { event }) => {
        const key = event.context.tenonPageKey;
        if (!key || typeof response.body !== "string" || ERROR_PAGE.test(event.path)) return;
        const { res } = event.node;
        const page = {
          status: response.statusCode ?? 200,
          // An older Nuxt leaves the headers of the event out of the hook's, such as the ones of a route rule.
          headers: {
            "content-type": res.getHeader("content-type"),
            "cache-control": res.getHeader("cache-control"),
            vary: res.getHeader("vary"),
            ...response.headers,
            "set-cookie": res.getHeader("set-cookie"),
          },
          body: response.body,
        };
        const stored = storePage(key, page, cms, store);
        if (!stored) return;

        response.headers ??= {};
        response.headers[PAGE_CACHE_HEADER] = "MISS";
        // Nitro connects `event.waitUntil` on Cloudflare only, so the host's own comes first.
        const waitUntil = hostWaitUntil() ?? ((work) => event.waitUntil(work));
        waitUntil(stored.catch((error: unknown) => consola.withTag("tenon").error(error)));
      });

    // Nuxt puts the headers of `render:response` on the event before this hook runs. So the page is stored
    // without the `Cache-Control` that is set here, which is the visitor's alone.
    nitroApp.hooks.hook("beforeResponse", (event, { body }) => {
      const { res } = event.node;
      const own = body instanceof Response ? body.headers : undefined;
      const sends = (name: string) => own?.has(name) || res.getHeader(name) !== undefined;
      if (!isHtml(body, own, res)) return;

      if (cached && !sends(PAGE_CACHE_HEADER)) res.setHeader(PAGE_CACHE_HEADER, "BYPASS");
      if (!sends("cache-control"))
        res.setHeader("cache-control", htmlCacheControl(event.headers, cms));
    });
  };
}

/** Whether Nitro is about to send HTML. h3 sends a string as HTML unless a type is set. */
function isHtml(body: unknown, own: Headers | undefined, res: PageEvent["node"]["res"]): boolean {
  const fallback = typeof body === "string" ? "text/html" : "";
  const type = own?.get("content-type") ?? res.getHeader("content-type") ?? fallback;
  return String(type).startsWith("text/html");
}
