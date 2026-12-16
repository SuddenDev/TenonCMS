import { consola } from "consola";
import { pageCacheOf } from "../cms/create-cms.ts";
import {
  isStorablePage,
  lookupPage,
  PAGE_CACHE_HEADER,
  storePage,
  type ContentApi,
  type LookupOptions,
} from "./page-cache.ts";
import { htmlCacheControl } from "./html-cache-control.ts";
import { hostWaitUntil } from "./stores.ts";

export type CachedPageOptions = LookupOptions & {
  /** What answers `/_tenon`. Default: `cms`. On Cloudflare, pass the stub of the CMS object. */
  api?: ContentApi;
  /**
   * Keeps the host alive for work after the answer, such as storing the page. Cloudflare needs it; a Node server does
   * not. Default: the `waitUntil` of the request on Vercel.
   */
  waitUntil?(promise: Promise<unknown>): void;
  /**
   * Whether the framework holds a cookie for the answer that is not in its headers yet. It runs after `render`.
   * Astro needs it: it adds the cookies of `Astro.cookies` after its middleware. Such a page is never stored.
   */
  setsCookie?(): boolean;
};

/**
 * Answers a request from the page cache, or renders the page, answers it and stores it. For a framework whose
 * request handler can be wrapped, such as Astro or TanStack Start. Without `cache` it only renders.
 *
 * An HTML answer without a `Cache-Control` gets the one of `htmlCacheControl()`, also without `cache`. With `cache`
 * it also carries `x-tenon-cache`: `HIT`, `MISS` for a page it stores, else `BYPASS`.
 * @param cms The instance that `defineCms()` returns.
 * @param render Renders the response of `request`. It runs at most once.
 * @example
 * // TanStack Start, src/server.ts
 * fetch: (request, opts) => cachedPage(cms, request, () => handler.fetch(request, opts))
 */
export async function cachedPage(
  cms: object,
  request: Request,
  render: () => Response | Promise<Response>,
  {
    api = cms as ContentApi,
    waitUntil = hostWaitUntil(),
    setsCookie,
    ...lookup
  }: CachedPageOptions = {},
): Promise<Response> {
  if (!pageCacheOf(cms)) return sent(await render(), request, cms);

  const found = await lookupPage(request, cms, api, { ...lookup, waitUntil });
  if (found.response) return found.response;

  const response = await render();
  const { key } = found;
  if (!key || setsCookie?.() || !isStorablePage(response.status, response.headers))
    return sent(response, request, cms, "BYPASS");

  // The copy is read after the visitor got the answer, so a streamed page stays streamed.
  const copy = response.clone();
  const stored = copy
    .text()
    .then((body) =>
      storePage(
        key,
        { status: copy.status, headers: Object.fromEntries(copy.headers), body },
        cms,
        lookup.store,
      ),
    )
    .catch((error: unknown) => consola.withTag("tenon").error(error));
  waitUntil?.(stored);
  return sent(response, request, cms, "MISS");
}

/**
 * The answer as it goes out. HTML gets `x-tenon-cache` for a `state`, and the `Cache-Control` of
 * `htmlCacheControl()` when it has none. The page is stored without it, because it is the visitor's alone.
 * @returns `response` itself when nothing is added, such as for an answer that is no HTML.
 */
function sent(
  response: Response,
  request: Request,
  cms: object,
  state?: "MISS" | "BYPASS",
): Response {
  if (!response.headers.get("content-type")?.startsWith("text/html")) return response;
  if (!state && response.headers.has("cache-control")) return response;

  const headers = new Headers(response.headers);
  if (state) headers.set(PAGE_CACHE_HEADER, state);
  if (!headers.has("cache-control"))
    headers.set("cache-control", htmlCacheControl(request.headers, cms));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
