import { memoryStore } from "./memory-store.ts";

/** A rendered page as a store keeps it. */
export type StoredPage = { headers: [string, string][]; body: string };

/** Where rendered pages are kept. A `get` after `maxAge` seconds finds nothing. */
export type PageStore = {
  get(key: string): Promise<StoredPage | undefined>;
  set(key: string, page: StoredPage, maxAge: number): Promise<void>;
};

/** The part of the web's `Cache` that {@link cacheApiStore} uses. */
type WebCache = {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
};
type WebCaches = { default?: WebCache; open?(name: string): Promise<WebCache> };

/** The part of Vercel's Runtime Cache that {@link vercelStore} uses. */
type VercelCache = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, options: { ttl: number; name: string }): Promise<void>;
};

// Holds the page's own `Cache-Control` in a stored response, because the stored header sets the lifetime.
const OWN_CACHE_CONTROL = "x-tenon-cache-control";
const CACHE_NAME = "tenon-pages";

let memory: PageStore | undefined;

/**
 * The page store of the host the code runs on:
 * - Cloudflare Workers: the cache of the data center (`caches.default`).
 * - Vercel: the Runtime Cache of the request.
 * - Netlify, and any other host with the web's `caches`: a cache named `tenon-pages`.
 * - Everything else, such as Node: the memory of the process.
 */
export function pageStore(): PageStore {
  const caches = (globalThis as { caches?: WebCaches }).caches;
  if (caches?.default) return cacheApiStore(async () => caches.default!);

  const vercel = vercelCache();
  if (vercel) return vercelStore(vercel);

  if (caches?.open) return cacheApiStore(() => caches.open!(CACHE_NAME));
  return (memory ??= memoryStore());
}

/**
 * A page store over the web's Cache API. The key MUST be an `http` or `https` URL. A stored response carries
 * `s-maxage` as its lifetime and the page's own `Cache-Control` in a header of its own, which `get` gives back.
 */
export function cacheApiStore(open: () => Promise<WebCache>): PageStore {
  return {
    async get(key) {
      const response = await (await open()).match(key);
      if (!response) return undefined;

      const headers = new Headers(response.headers);
      const own = headers.get(OWN_CACHE_CONTROL);
      headers.delete(OWN_CACHE_CONTROL);
      // Cloudflare marks a match as `HIT`. Sent on, it would read as if Cloudflare cached the visitor's answer.
      headers.delete("cf-cache-status");
      if (own === null) headers.delete("cache-control");
      else headers.set("cache-control", own);
      return { headers: [...headers], body: await response.text() };
    },
    async set(key, page, maxAge) {
      const headers = new Headers(page.headers);
      const own = headers.get("cache-control");
      if (own !== null) headers.set(OWN_CACHE_CONTROL, own);
      headers.set("cache-control", `public, s-maxage=${maxAge}`);
      await (await open()).put(key, new Response(page.body, { headers }));
    },
  };
}

/**
 * A page store over Vercel's Runtime Cache. The cache takes short keys, so the key is hashed, and the entry holds
 * the full key, which `get` compares: two keys with the same hash never share a page.
 */
export function vercelStore(cache: VercelCache): PageStore {
  return {
    async get(key) {
      const entry = (await cache.get(await hashed(key))) as (StoredPage & { key?: string }) | null;
      if (entry?.key !== key) return undefined;
      return { headers: entry.headers, body: entry.body };
    },
    async set(key, page, maxAge) {
      await cache.set(await hashed(key), { key, ...page }, { ttl: maxAge, name: key });
    },
  };
}

async function hashed(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return `tenon-page-${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

type HostContext = { waitUntil?(promise: Promise<unknown>): void };
type VercelContext = HostContext & { cache?: VercelCache };

/**
 * The context of the current request on Vercel, or `undefined` elsewhere. Vercel puts it behind this symbol, where
 * its own `@vercel/functions` package reads it too.
 */
function vercelContext(): VercelContext | undefined {
  return (globalThis as Record<symbol, { get?(): VercelContext } | undefined>)[
    Symbol.for("@vercel/request-context")
  ]?.get?.();
}

const vercelCache = () => vercelContext()?.cache;

/**
 * Keeps the host alive for work after an answer: the `waitUntil` of the request on Vercel and Netlify. A server process
 * keeps running, so there it has nothing to do.
 * @returns `undefined` on any other host with the web's `caches`, such as Cloudflare. It MAY stop such work, so the
 * caller passes the host's own `waitUntil`.
 */
export function hostWaitUntil(): ((promise: Promise<unknown>) => void) | undefined {
  // Netlify's global holds the context of the current request, and `null` outside of one.
  const { Netlify } = globalThis as { Netlify?: { context?: HostContext | null } };
  const host = vercelContext() ?? Netlify?.context;
  if (host) return host.waitUntil && ((promise) => host.waitUntil!(promise));
  if ((globalThis as { caches?: WebCaches }).caches) return undefined;
  return () => {};
}
