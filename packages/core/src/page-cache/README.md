# page-cache

The opt-in cache of rendered HTML (`cache` in `defineCms()`), for every framework and host. A page here is the HTML of one URL, whatever collection it shows. Published as `tenoncms/page-cache`. Users read about it in `docs/content/docs/1.core/4.building-your-site/5.cache.md`.

## How it works

A page is stored under its URL, the build id and the content version (`GET /_tenon/content-version`, see `src/content/`). So a publish or a deploy makes the old pages unreachable, and nothing is ever purged. The build and the version are appended to the query as `tenon-page`. A `tenon-page` that the visitor sends MUST stay in the key, because the page renders with it. The stores drop a page after `maxAge` seconds.

`lookupPage(request, cms, api)` decides everything before the render:

1. It returns `{}` (skip the cache) without `cache`, in development (`isDevelopment()`, `src/auth/config/base-url.ts`) and for every request that is not an anonymous `GET` of a page. `isAnonymousRequest()` (`src/auth/`) refuses the session cookie, the session hint, the preview cookie, an API key and `Authorization`. `/_tenon`, the admin and a path with a file extension are no pages. No cache MAY serve a signed-in request, so every new cache MUST reuse this check.
2. It reads the content version from `api` (`cms` itself, or the stub of the CMS object on Cloudflare) at most once in five seconds per process. The last version also lies in the store, under the URL of the endpoint and the build, so a new process knows it. When a version is known and the answer takes longer than 50 ms, the known one stands in and the read ends in `waitUntil`: a sleeping CMS object takes about half a second to wake. So the first visitor after a publish MAY get the old page once. Without `waitUntil` the lookup waits, because a host that stops the read would serve the old version until it expires. After a failed read nothing stands in: the next request waits, and without an answer it skips the cache.
3. It returns the stored page as `response` (a hit), or only the `key` (a miss).

`storePage(key, page, cms)` stores after the render. `isStorablePage()` refuses a page that is not a 200, is not HTML, sets a cookie, sends `private`, `no-store` or `no-cache`, which is how a host keeps a personal page out, or has a `Vary` that names more than `Accept-Encoding`. A framework can hold such a header outside the response it hands over, and a page MUST NOT be stored without it: Astro adds the cookies of `Astro.cookies` after its middleware, so its glue passes `setsCookie` to `cachedPage()`, and an older Nuxt leaves the headers of the event out of `render:response`, so `nitroPageCache()` reads `set-cookie`, `cache-control` and `vary` from the event. A store that fails counts as a miss.

The settings (`maxAge`, the admin path, the name of the session cookie) come from the instance through `pageCacheOf()` (`src/cms/create-cms.ts`). So the glue of each adapter is always installed and does nothing without the option.

## Stores

`pageStore()` picks the store of the host at runtime:

| Host                                       | Store                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Cloudflare Workers (`caches.default`)      | `cacheApiStore()`. The lifetime is `s-maxage`; the page's own `Cache-Control` rides in a header. |
| Vercel (`@vercel/request-context`)         | `vercelStore()` over the Runtime Cache, read from the request's context without a dependency.    |
| Netlify and other hosts with `caches.open` | `cacheApiStore()` over a cache named `tenon-pages`.                                              |
| Everything else                            | `memoryStore()`: up to 64 MB per process, least recently read pages go first.                    |

`hostWaitUntil()` gives the `waitUntil` of Vercel or Netlify, one that does nothing in a Node process, and `undefined` on any other host with `caches`. The Cloudflare glue passes its own. Nuxt's `event.waitUntil` exists on every host, also where it keeps nothing alive, so only the Cloudflare middleware MAY pass it.

The build id matters only where the store outlives a deploy. On Cloudflare the bundler compiles core, so the Astro integration and `tenonAdmin()` define `__TENON_BUILD_ID__` (`src/integrations/build-id.ts`), and Nuxt passes its `buildId`. On Vercel it is `VERCEL_DEPLOYMENT_ID`. The stores of Netlify and of a Node process start empty with each deploy.

## How the frameworks use it

- Astro and TanStack Start wrap the render with `cachedPage(cms, request, render)`. It clones the response and reads the copy after the visitor got the answer, so a streamed page stays streamed. Astro's glue is `integrations/astro/page-cache.ts` (and `astro/cloudflare/page-cache.ts`), a `post` middleware. A TanStack Start host calls it in `src/server.ts`.
- Nuxt on Nitro 2 cannot wrap its renderer. So a middleware calls `lookupPage()` and puts the key on the event, and `nitroPageCache(cms)` stores the page on `render:response` (`integrations/nuxt/runtime/server/`). It skips Nuxt's error page, which renders with a 200 in an inner request to `/__nuxt_error`. Its `beforeResponse` hook marks every other HTML answer, because the admin and a server route do not pass the renderer. On Nitro 3 a middleware wraps the renderer, so `integrations/nuxt/runtime/nitro3/` calls `cachedPage()`.

Both set `x-tenon-cache` on every HTML answer: `HIT`, `MISS` for a page they store, else `BYPASS`. An answer that is no HTML, such as JSON or a file, gets no header.

Both also set `Cache-Control` on every HTML answer that has none, with or without `cache`: `htmlCacheControl()` gives `private, no-cache` for a request that `isAnonymousRequest()` passes and `private, no-store` for every other. A shared cache knows a page by its URL alone, and Cloudflare's Workers Caching keeps a 200 without the header for two hours, so no HTML MAY leave without one. The header is set after the store decision: a stored page never holds it, and a hit gets it in `lookupPage()`.

## Files

| File                    | Holds                                                                    |
| ----------------------- | ------------------------------------------------------------------------ |
| `config.ts`             | `CacheOptions`, and `resolvePageCache()`, which checks `maxAge`.         |
| `page-cache.ts`         | `lookupPage()`, `storePage()`, `isStorablePage()` and the key.           |
| `cached-page.ts`        | `cachedPage()`: lookup, render and store around one request handler.     |
| `nitro-page-cache.ts`   | `nitroPageCache()`: the Nitro plugin that stores rendered pages.         |
| `html-cache-control.ts` | `htmlCacheControl()`: the `Cache-Control` of HTML that sets none.        |
| `stores.ts`             | `pageStore()`, `cacheApiStore()`, `vercelStore()` and `hostWaitUntil()`. |
| `memory-store.ts`       | `memoryStore()`.                                                         |
| `index.ts`              | The exports of `tenoncms/page-cache`.                                    |

## Not tested on the real host

Vercel's Runtime Cache and Netlify's cache are used as their docs describe them. The tests cover them with stand-ins only.
