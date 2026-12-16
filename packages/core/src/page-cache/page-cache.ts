import { isDevelopment } from "../auth/config/base-url.ts";
import { isAnonymousRequest } from "../auth/get-caller.ts";
import { API_BASE } from "../client/constants.ts";
import { pageCacheOf } from "../cms/create-cms.ts";
import { htmlCacheControl } from "./html-cache-control.ts";
import { hostWaitUntil, pageStore, type PageStore } from "./stores.ts";

/** The response header that tells how the page cache answered: `HIT`, `MISS` or `BYPASS`. */
export const PAGE_CACHE_HEADER = "x-tenon-cache";

// The query parameter of a key that holds the build and the content version.
const KEY_PARAM = "tenon-page";
// How long a process trusts the content version it read. A publish shows after at most this long.
const VERSION_FRESH_MS = 5000;
// How long a visitor waits for a new content version when an older one is known. An awake CMS nearby answers in time.
// One that sleeps or runs far away does not.
const VERSION_WAIT_MS = 50;
// Headers that describe the bytes of one response. A stored page is sent again as a new body.
const BODY_HEADERS = ["content-length", "content-encoding", "transfer-encoding"];

// The Astro integration and `tenonAdmin()` define it where the bundler compiles core, which is the case on
// Cloudflare. See `integrations/build-id.ts`.
declare const __TENON_BUILD_ID__: string | undefined;

/** What answers `/_tenon`: the instance itself, or on Cloudflare the stub of the CMS object. */
export type ContentApi = { fetch(request: Request): Promise<Response> };

/** A rendered page, as the framework hands it over. Header names MAY have any case. */
export type RenderedPage = {
  status: number;
  headers: Record<string, string | readonly string[] | number | undefined>;
  body: string;
};

/**
 * What {@link lookupPage} found. `response` is the stored page. Only `key`: nothing is stored, so render the page
 * and pass it to {@link storePage} under this key. Neither: the request skips the cache.
 */
export type PageLookup = { response?: Response; key?: string };

export type LookupOptions = {
  /**
   * The id of the build. Pages of another build point at files that are gone, so they are never served. Default:
   * the id the adapter gave the build, or the deployment id on Vercel.
   */
  build?: string;
  /** Default: the store of the host, from `pageStore()`. */
  store?: PageStore;
  /**
   * Keeps the host alive for work after the answer. With it, a slow content version does not hold up a stored page:
   * the last known version stands in, and the new one counts from the next request on. Without it, the lookup waits,
   * because a host that stops the work would serve old pages until they expire. Default: `hostWaitUntil()`.
   */
  waitUntil?(promise: Promise<unknown>): void;
  /** The time in milliseconds. A test passes its own. */
  now?: number;
};

/** The content version a process read last. `version` is `undefined` after a read that failed. */
const versions = new WeakMap<object, { version: string | undefined; until: number }>();

/**
 * Looks up the rendered page of a request in the page cache. The key holds the URL, the build and the content
 * version, so a publish or a deploy makes the old pages unreachable without a purge.
 *
 * A request skips the cache unless it is an anonymous `GET` of a page: one with a session, the session hint, the
 * preview cookie, an API key or an `Authorization` header always renders, and so do `/_tenon`, the admin and a path
 * with a file extension. Everything skips the cache without `cache`, in development, and when `api` does not
 * answer the content version. A store that fails counts as a miss: the cache MUST NOT take the site down.
 * @param cms The instance that `defineCms()` returns. It holds the settings of the page cache.
 * @param api What answers `/_tenon/content-version`: `cms`, or on Cloudflare the stub of the CMS object.
 */
export async function lookupPage(
  request: Request,
  cms: object,
  api: ContentApi,
  {
    build = buildId(),
    store = pageStore(),
    waitUntil = hostWaitUntil(),
    now = Date.now(),
  }: LookupOptions = {},
): Promise<PageLookup> {
  // A dev server renders code that changes, so a stored page would hide the change.
  if (isDevelopment(env()) || !isAnonymousPageRead(request, cms)) return {};
  const { origin } = new URL(request.url);
  const version = await contentVersion(cms, api, origin, { build, store, waitUntil, now });
  if (version === undefined) return {};

  const url = new URL(request.url);
  // `append()` keeps a `tenon-page` that the visitor sends, so `/a?tenon-page=x` never shares the key of `/a`.
  url.searchParams.append(KEY_PARAM, `${build}.${version}`);
  const key = url.href;
  const stored = await store.get(key).catch(() => undefined);
  if (!stored) return { key };

  const headers = new Headers(stored.headers);
  headers.set(PAGE_CACHE_HEADER, "HIT");
  if (!headers.has("cache-control"))
    headers.set("cache-control", htmlCacheControl(request.headers, cms));
  return { response: new Response(stored.body, { headers }) };
}

/**
 * Whether a rendered page MAY be stored: a 200 with HTML that sets no cookie, does not forbid caching with
 * `private`, `no-store` or `no-cache` and varies by no request header but the encoding. The key holds the URL
 * alone, so anything else is personal, temporary or no page.
 */
export function isStorablePage(status: number, headers: Headers): boolean {
  if (status !== 200 || headers.has("set-cookie")) return false;
  if (!headers.get("content-type")?.startsWith("text/html")) return false;
  if (/\b(private|no-store|no-cache)\b/i.test(headers.get("cache-control") ?? "")) return false;

  const varies = (headers.get("vary") ?? "").split(",").map((name) => name.trim().toLowerCase());
  return varies.every((name) => name === "" || name === "accept-encoding");
}

/**
 * Stores a rendered page under the key of {@link lookupPage}, for `cache.maxAge` seconds.
 * @returns The write, to hand to `waitUntil()`, or `undefined` when the page is not stored, see
 * {@link isStorablePage}.
 */
export function storePage(
  key: string,
  page: RenderedPage,
  cms: object,
  store: PageStore = pageStore(),
): Promise<void> | undefined {
  const settings = pageCacheOf(cms);
  if (!settings) return undefined;

  const headers = new Headers();
  for (const [name, value] of Object.entries(page.headers))
    if (value !== undefined) headers.set(name, ([] as unknown[]).concat(value).join(", "));
  if (!isStorablePage(page.status, headers)) return undefined;

  for (const name of [PAGE_CACHE_HEADER, ...BODY_HEADERS]) headers.delete(name);
  return store.set(key, { headers: [...headers], body: page.body }, settings.maxAge);
}

function isAnonymousPageRead(request: Request, cms: object): boolean {
  const settings = pageCacheOf(cms);
  if (!settings || request.method !== "GET") return false;

  const { pathname } = new URL(request.url);
  if (isUnder(pathname, API_BASE) || (settings.admin && isUnder(pathname, settings.admin)))
    return false;
  // A file of the site, such as `/app.js` or `/feed.xml`, is no rendered page.
  if (/\.[a-z0-9]+$/i.test(pathname) && !pathname.endsWith(".html")) return false;
  return isAnonymousRequest(request.headers, settings.sessionCookie);
}

const isUnder = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

/**
 * The content version, read from `api` at most once in {@link VERSION_FRESH_MS} per process. The version is kept in
 * `store` too, so a new process knows the last one.
 *
 * With `waitUntil`, a known version stands in for an answer that takes longer than {@link VERSION_WAIT_MS}. So the
 * first visitor after a publish MAY get the old page once.
 * @returns `undefined` when `api` does not answer it.
 */
async function contentVersion(
  cms: object,
  api: ContentApi,
  origin: string,
  {
    build,
    store,
    waitUntil,
    now,
  }: LookupOptions & { build: string; store: PageStore; now: number },
): Promise<string | undefined> {
  const known = versions.get(cms);
  if (known?.version !== undefined && now < known.until) return known.version;

  const key = `${origin}${API_BASE}/content-version?${KEY_PARAM}=${encodeURIComponent(build)}`;
  const stored = await storedVersion(store, key);
  // After a failed read no old version stands in, so a CMS that is down does not hide behind old pages.
  const last = known ? known.version && (stored ?? known.version) : stored;

  const answer = readVersion(api, origin).then((version) => {
    versions.set(cms, { version, until: now + VERSION_FRESH_MS });
    return version;
  });
  const saved = answer.then(async (version) => {
    if (version === undefined || version === stored) return;
    await store.set(key, { headers: [], body: version }, pageCacheOf(cms)!.maxAge).catch(() => {});
  });
  waitUntil?.(saved);

  if (last === undefined || !waitUntil) return answer;
  return withinWait(answer, last);
}

const storedVersion = (store: PageStore, key: string) =>
  store.get(key).then(
    (stored) => stored?.body,
    () => undefined,
  );

/** Reads the content version from `api`. Never rejects: `undefined` stands for no answer. */
async function readVersion(api: ContentApi, origin: string): Promise<string | undefined> {
  try {
    const response = await api.fetch(new Request(`${origin}${API_BASE}/content-version`));
    if (!response.ok) return undefined;
    const { version }: { version?: unknown } = await response.json();
    return typeof version === "string" ? version : undefined;
  } catch {
    return undefined;
  }
}

/** The value of `answer`, or `fallback` when it takes longer than {@link VERSION_WAIT_MS}. */
async function withinWait<T>(answer: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), VERSION_WAIT_MS);
  });
  try {
    return await Promise.race([answer, wait]);
  } finally {
    clearTimeout(timer);
  }
}

const env = () =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * The id of the build: the one the adapter defined, else the deployment id of Vercel. Elsewhere the store starts
 * empty with each deploy, so no id is needed.
 */
function buildId(): string {
  if (typeof __TENON_BUILD_ID__ === "string") return __TENON_BUILD_ID__;
  return env().VERCEL_DEPLOYMENT_ID ?? "";
}
