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
import { hostWaitUntil } from "./stores.ts";

export type CachedPageOptions = LookupOptions & {
  /** What answers `/_tenon`. Default: `cms`. On Cloudflare, pass the stub of the CMS object. */
  api?: ContentApi;
  /**
   * Keeps the host alive until the page is stored. Cloudflare needs it; a Node server does not. Default: the
   * `waitUntil` of the request on Vercel.
   */
  waitUntil?(promise: Promise<unknown>): void;
};

/**
 * Answers a request from the page cache, or renders the page, answers it and stores it. For a framework whose
 * request handler can be wrapped, such as Astro or TanStack Start. Without `cache` it only renders.
 *
 * The answer of an HTML page carries `x-tenon-cache`: `HIT`, `MISS` for a page it stores, else `BYPASS`.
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
  { api = cms as ContentApi, waitUntil = hostWaitUntil, ...lookup }: CachedPageOptions = {},
): Promise<Response> {
  if (!pageCacheOf(cms)) return render();

  const found = await lookupPage(request, cms, api, lookup);
  if (found.response) return found.response;

  const response = await render();
  if (!response.headers.get("content-type")?.startsWith("text/html")) return response;
  const { key } = found;
  if (!key || !isStorablePage(response.status, response.headers)) return marked(response, "BYPASS");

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
  waitUntil(stored);
  return marked(response, "MISS");
}

function marked(response: Response, state: "MISS" | "BYPASS"): Response {
  const headers = new Headers(response.headers);
  headers.set(PAGE_CACHE_HEADER, state);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
