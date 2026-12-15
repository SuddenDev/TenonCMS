/**
 * The `cache` option of `defineCms()`. With it, Tenon keeps the rendered HTML of each URL in the cache of the host:
 * the Cloudflare cache, the Runtime Cache of Vercel, the cache of Netlify, or the memory of a Node server. A request
 * with a session always renders. Without the option, nothing is kept.
 */
export type CacheOptions = {
  /** The seconds a rendered page MAY stay in the cache. A change of published content replaces it within seconds. */
  maxAge: number;
};

/** What the page cache needs of an instance. */
export type PageCacheSettings = {
  /** Seconds a rendered page stays in the cache. */
  maxAge: number;
  /** The path of the admin, which is never cached, or `false` without one. */
  admin: string | false;
  /** The name of the session cookie, without the secure prefix. */
  sessionCookie: string;
};

/**
 * The settings of the page cache from the `cache` option.
 * @returns `undefined` without `cache`: the page cache is off.
 * @throws For a `maxAge` that is not a whole number of seconds above 0.
 */
export function resolvePageCache(
  cache: CacheOptions | undefined,
  admin: string | false,
  sessionCookie: string,
): PageCacheSettings | undefined {
  if (!cache) return undefined;
  const { maxAge } = cache;
  if (!Number.isSafeInteger(maxAge) || maxAge < 1)
    throw new Error("tenoncms: `cache.maxAge` MUST be a whole number of seconds above 0.");
  return { maxAge, admin, sessionCookie };
}
