import { consola } from "consola";
import { isAnonymousRequest } from "../../auth/get-caller.ts";
import { API_BASE } from "../../client/constants.ts";
import { sessionCookieOf } from "../../cms/create-cms.ts";
import type { Schema } from "../../schema/index.ts";
import type { DurableObjectStub } from "./object-client.ts";

type WebCache = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

const FILE_PATH = new RegExp(`^${API_BASE}/media/(files|img|thumbnail)/`);

// A copy of the body waits in memory when the visitor reads slower than the cache, and a Worker has 128 MB.
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Keeps public media files in the cache of the data center that asks, so they need no trip to the CMS object, which
 * runs in one place. The file's own `Cache-Control` says whether and how long.
 *
 * Only a visitor's `GET` of a file uses the cache. Everything else goes to the object, and so does every request when
 * the media library has a `read` rule.
 * @returns The stub with the cache in front, or `stub` itself where there is no Cloudflare cache, as on Node.
 */
export function withMediaCache(stub: DurableObjectStub, cms: object): DurableObjectStub {
  const cache = (globalThis as { caches?: { default?: WebCache } }).caches?.default;
  const { collections } = (cms as { schema: Schema }).schema;
  if (!cache || collections?.media?.access?.read !== undefined) return stub;

  return {
    async fetch(request) {
      if (!isPublicFileRead(request, cms)) return stub.fetch(request);

      // The Cache API answers `Range` and `If-None-Match` itself.
      const kept = await cache.match(request);
      if (kept) return kept;

      const response = await stub.fetch(request);
      if (isCacheable(response)) await keep(cache, request.url, response.clone());
      return response;
    },
  };
}

const isPublicFileRead = (request: Request, cms: object) =>
  request.method === "GET" &&
  FILE_PATH.test(new URL(request.url).pathname) &&
  isAnonymousRequest(request.headers, sessionCookieOf(cms));

/** Whether the answer is a whole file that every visitor gets. A part (206) MUST NOT be kept. */
const isCacheable = ({ status, headers }: Response) =>
  status === 200 &&
  /^public\b/.test(headers.get("cache-control") ?? "") &&
  Number(headers.get("content-length") ?? Infinity) <= MAX_BYTES;

/** Stores the answer after the visitor has it. A failure costs only the next visitor time. */
async function keep(cache: WebCache, url: string, response: Response) {
  // Loaded here, because Node reads this module too and has no such import.
  const { waitUntil } = await import("cloudflare:workers");
  waitUntil(
    cache
      .put(new Request(url), response)
      .catch((error: unknown) => consola.withTag("tenon").error("Media cache:", error)),
  );
}
