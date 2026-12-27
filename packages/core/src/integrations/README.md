# integrations

Framework adapters, frontend components and preview helpers live here, grouped by framework. Shared rich-text rendering and preview runtime logic stay in their feature modules. Admin mounting helpers stay in `admin/vue/` and `admin/react/`.

`admin/client-refs/client-modules.ts` owns the environment boundary. Its server loader emits one reference per runtime export of a `.client` entry, using root-relative module IDs; published plugin builds map those IDs to public package exports. Its browser resolver rejects server-only dependencies. `client-module.ts` reads export names without executing modules. `collectClientRefs()` stops at `.client` boundaries and registers their exports, retaining admin-bar reachability for the CSS check. The existing registry and lazy mount lifecycle handle both typed imports and explicit references.

In dev, `clientReferences()` watches scanned config files through Vite's server watcher and refreshes the registry through `hotUpdate()`. It MUST keep those files out of the browser module graph, because Nuxt's warmup follows every dependency. Build watching uses `addWatchFile()`.

Framework integrations:

- `tenoncms/astro`
- `tenoncms/nuxt`
- `tenoncms/vite`

Databases. Each returns `{ dialect }` and imports its driver, an optional peer dependency:

- `tenoncms/libsql`: `libsql(urlOrConfig)` over `@libsql/client` with `libsqlDialect()` (`src/db/adapters/`). The client opens on the first query.
- `tenoncms/sqlite`: `sqlite(path)` over Node's built-in `node:sqlite` with `nodeSqliteDialect()` (`src/db/adapters/`). Nothing to install. The database opens on the first query.
- `tenoncms/postgres`: `postgres(urlOrPoolConfig)` builds the `database` over a `pg` pool that reads `bigint` as a number.
- `tenoncms/pglite`: `pglite(client)` builds the `database` over a PGlite instance with `pgliteDialect()` (`src/db/adapters/`). A folder on disk gets a `tenon.lock` with the process id (`lockFolder()`), because PGlite does not lock it and two processes lose each other's writes. Another running process makes `pglite()` throw. A lock of this process or of a stopped one is taken over.

Runtime adapter:

- `tenoncms/cloudflare`: runs the CMS inside a SQLite-backed Durable Object that is also the job clock. `durableObject()` is the config's `database`, and its options (`jurisdiction`, `locationHint`) place the object. `tenonObject(cms)` returns the object class. `cmsObjectStub(env.CMS, cms)` returns the object's stub: it reads the placement through `databaseOf()` (`src/cms/`), so every call to the object MUST go through it. The stub answers public media files from the cache of the data center (`cloudflare/media-cache.ts`). `createObjectClient(request, stub)` is the HTTP client for code outside the object. Each object gets its own copy of the instance through `withDatabase()` (`src/cms/`), bound to its storage by `durableObjectDialect()` (`src/db/adapters/`). The config's own instance keeps its schema and `localization`, but every database call throws. The entry also exports `withDatabase()` for the Nuxt dev server.

The page cache (`src/page-cache/`) is connected by every adapter. Without `cache` in the config it stores nothing and only sets `Cache-Control` on HTML that has none. Astro adds `astro/page-cache.ts` as a `post` middleware, so the host's own middleware runs before a stored page is served. Nuxt adds the middleware `page-cache.ts` after the host's handlers and the plugin `page-cache-store.ts` (`nuxt/lib/page-cache.ts`), with its `buildId` as `#tenon/page-cache`. A TanStack Start host calls `cachedPage()` in its server entry. `build-id.ts` defines the build id for the Astro integration and `tenonAdmin()`.

Each adapter switches to the object on Cloudflare:

- Astro, with `@astrojs/cloudflare`: the `cloudflare/` route and middleware.
- Nuxt, on Nitro's Cloudflare presets: `nuxt/lib/cloudflare.ts` swaps the `/_tenon` handler for `object-handler.ts`, adds `CmsObject` to the Worker entry and drops the jobs task. It also keeps the import of `reflect-metadata`, which `@better-auth/passkey` needs and Nitro 2 drops. It also swaps the page cache middleware for `object-page-cache.ts`, which asks the object for the content version. Nitro 2's dev server reaches bindings through Wrangler's platform proxy, which cannot run the Worker's own objects. So there `nuxt dev` points `#tenon/server-cms` at `local-cms.ts`: a copy of the CMS on `.wrangler/state/tenon/cms.db`. Nitro 3's dev server runs the object in workerd.
- `tenonAdmin()`, next to `@cloudflare/vite-plugin`: it bundles core, minifies the Worker and builds the client before the Worker. The host writes the Worker entry that exports `CmsObject` and the routes that call the object.

Each integration points `#tenon/config` at the host's `tenon.config.ts`, mounts `/_tenon` (`cms.fetch`, see `src/http/`), serves the admin page (`src/admin/`) and starts the preview runtime (`src/preview/`). Astro and Nuxt also mount `/sitemap.xml`, `/robots.txt`, `/llms.txt` and the two OAuth discovery documents under `/.well-known/` on the same handler, except a path that `siteRoutes()` finds served by the host (see `src/seo/` and `src/auth/`). The TanStack Start example and starters serve them with a route file (`[.]well-known.$.ts`). A host or proxy that drops paths that start with a dot breaks the sign-in of agents by URL.
`tenoncms/vite` only serves the admin; the host mounts the API itself. (see the tanstack start example)

`dev-auth.ts` supplies development auth with the actual listener URL, including a port selected after a conflict. Astro's `astro:server:start`, Nuxt's `listen`, and Vite's `listening` event set the internal `__TENON_DEV_ORIGIN`. Workers that do not inherit it bind the first validated development request's origin per instance. `dev-auth.ts` defines `import.meta.env.TENON_DEV_HOST` for that check; only loopback hosts and the adapter-configured hostname MAY seed the fallback. Core uses a dynamic development allowlist, with that URL as the requestless fallback. An explicit `auth.baseURL` or `site.url` replaces it. See [auth](../auth/README.md).

## Job clock

Each adapter starts the clock of `cms.jobs.run()` (see `src/jobs/`), unless its `jobs` option is `false`:

- Nuxt and `tenonAdmin()` schedule the Nitro task `tenon:jobs` every minute. `nitro-jobs.ts` holds the task name and merges the entry into the host's `scheduledTasks`. Nuxt registers `nuxt/runtime/server/jobs-task.ts`, which runs `#tenon/server-cms`. `tenonAdmin()` carries a Nitro module (the `nitro` key of the Vite plugin) with a virtual handler that imports the host's config.
- The Astro middleware starts `astro/jobs-interval.ts` on the first request, on Node and in `astro dev`.
- `tenonObject()` sets the Durable Object alarm: `arm-alarm.ts` decides, `wake(at)` moves it forward, `alarm()` runs the jobs. On Cloudflare, Nuxt drops its task with `withoutJobsTask()`, and `tenonAdmin()` has no Nitro to run one.

## Frontend helpers

- `tenoncms/vue`: `vue/index.ts`, the Vue components `Image`, `Picture`, `Link`, `Blocks` (with `useBlockEdit()`) and `Richtext`. They take `as` and `asChild` through `vue/primitive.ts`. Nuxt registers them as `TenonImage`, `TenonPicture`, `TenonLink` (`nuxt/runtime/components/link.ts`, with `NuxtLink` as `as`), `TenonBlocks` and `TenonRichtext`.
- `tenoncms/react`: `react/index.ts`, the same components for React, with `as` and `asChild` through `react/primitive.ts`, plus `Seo` (`react/seo.ts`, tags that React 19 hoists into `<head>`). Block components get `edit` as a prop.
- `tenoncms/astro/components`: `astro/components/`, the same components as `.astro` files, without `asChild`, plus `Seo`, which reads the settings globals from `Astro.locals.tenon` when they are not passed, and `site.url` from `#tenon/config` (on Cloudflare `Astro.locals.tenon` is an HTTP client without it; the Worker loads the same config). `Link` renders a plain `<a>`.
- `tenoncms/components`: `components.ts`, the shared helpers `imageAttrs()`, `pictureAttrs()`, `linkAttrs()` and `editBlock()`. The `Seo` components and `useTenonSeo()` share `seoHead()` from `helpers/`.
- `tenoncms/richtext/vue`, `tenoncms/richtext/react` and `tenoncms/richtext/astro`: `Richtext` alone. Vue also covers Nuxt.
- `tenoncms/preview/vue` and `tenoncms/preview/react`: `vue/preview.ts` and `react/preview.ts`, exporting `useDraft()`.

These public imports remain independent of the source layout. The TypeScript helpers are tsdown entries; the Astro components are copied into `dist/integrations/astro/components/` for the host to compile. See [rich text](../richtext/README.md) and [preview](../preview/README.md) for usage.

### The main image

`Blocks` finds the main image with `findMainImage()` (`media/runtime/main-image.ts`), and `Image` and `Picture` pass a check for it to `imageAttrs()` or `pictureAttrs()`. How the check reaches them depends on the framework:

- Vue: the outermost `Blocks` provides it under `isMainImageKey` (`vue/blocks.ts`). A nested `Blocks` finds it and provides none. The pick is computed, so it follows the live preview.
- React and Astro have no context in server components and `.astro` files. `Blocks` marks the image object in a store of `createMainImages()` before its blocks render, and marks nothing for block items it has seen inside another block. The stores are `mainImages` in `react/image.ts` and in `components.ts` (Astro).

Each renderer MUST keep its own store. An Astro island gets serialized props in the browser, so a mark that React read from Astro on the server would break hydration. An image in such an island, or in a client component below a server `Blocks`, stays lazy. `Blocks` in a block that loads its own data in React or Astro is not known as nested and picks an image of its own.

## Follow the setup

The Astro integration and the Nuxt module set up a host through:

alias `#tenon/config` → API route → `admin/` (path, references, favicon, entry, page) → preview runtime → injected types

The alias points the runtime files at the host's config. The API route passes every `/_tenon` request to `cms.fetch`. `readAdminPath()` reads `admin.path` from the config's source with the client-registry parser (below), resolves `process.env.NAME` through Vite's `loadEnv()` and returns a `define` for it. `adminPath()` validates the result; the admin page loads `src/admin/entry.ts`, a second client entry in the host's Vite build. The preview runtime gets the admin path (or `false`) for the admin bar's links: Astro writes it into the injected script, Nuxt into `runtimeConfig.public.tenon.admin`. Last, the types fill the client's `Register`, and on Astro `App.Locals`.

## The client registry

The config runs on the server, but some of what it describes runs in the browser: a custom field, an admin page, an admin bar button. The host points to that browser code with `clientRef("./src/admin/color.ts#mountColor")`. A `clientRef()` is only a string. It does not load anything.

The client registry is the list that turns those strings into code. It is a virtual module, `#tenon/client-registry`, that the integration generates at build time. It maps every string to a lazy `import()` of the file and export behind it:

```ts
{ "./src/admin/color.ts#mountColor": () => import("/abs/path/src/admin/color.ts").then(m => m.mountColor) }
```

The admin page (`admin/entry.ts`) and the admin bar import this module, and the server sends only the `clientRef()` strings. When the browser needs `mountColor`, it looks the string up here. The host's own Vite build compiles and bundles each module as usual, so hot reload works and nothing is installed in the admin. The code of a module only loads when something uses it.

Because the server config MUST NOT run in the browser build, the integration cannot ask the config for its references. It reads the config's source and finds the `clientRef()` calls itself. That is why a `clientRef()` MUST be a literal string. In dev, Astro and `tenonAdmin()` pick up a new reference without a restart. On Nuxt, restart the dev server if it does not appear.

The `imports` field of `tenoncms` maps the specifier to an empty registry (`admin/empty-registry.ts`), so a site
without an adapter still bundles `tenoncms/preview`. Vite's own resolver reads that field before normal plugins run,
and its dependency optimizer runs no host plugins. So `clientReferences()` MUST stay `enforce: "pre"` and keep the
specifier external in `optimizeDeps`, or adapter hosts get the empty registry.

### How the list is built

`clientReferences()` serves `#tenon/client-registry`. Its `load` hook flows through:

`client-references.ts` → `collect-client-refs.ts` → `module-syntax.ts` → `scan-refs.ts` → `resolve-import.ts` → `check-site-styles.ts`

The host writes `clientRef("./path.ts#export")` in its server configuration. The browser needs the module behind it, so the plugin finds each call from source and never runs the configuration. `collectClientRefs()` starts at `tenon.config.ts` and visits every module it imports. `parseModule()` and `describeModule()` read one file: its imports, exports, re-exports and declarations. `scanModule()` finds the `clientRef()` calls of that file. `resolveImport()` skips Node built-ins and the package's own entries, then asks Vite to resolve the rest. Last, the plugin resolves each specifier to a file and writes one lazy `import()` per reference.

A reference is a _site_ reference when `adminBar` reaches it. The admin bar runs on the host's own pages, so its modules MUST NOT import styles. The crawl therefore scans two ways:

- The first scan of a file covers the whole file and follows all its imports. Everything below an `adminBar` property, and every local declaration it uses, counts as site.
- When `adminBar` uses an import, that module gets a second scan of just that export (`scanExport()`). It follows only what the export uses, through re-exports and `export *` too. Every `clientRef()` found there is a site reference.

`checkSiteStyles()` then walks the module graph of every site reference and rejects eager CSS and Vue `<style>` blocks. CSS imported with `?inline` or `?raw` is fine, because the bar mounts it inside its shadow root.

## Files

| Path                                       | Responsibility                                                                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `admin/types.ts`                           | `AdapterOptions`. `tenoncms/nuxt` exports it as `Options`.                                                                                                                                 |
| `admin/read-admin-path.ts`                 | `readAdminPath()`: reads `admin.path` from the config's source, and `configResolver`, the file resolver the adapters pass it.                                                              |
| `admin/client-refs/client-references.ts`   | `clientReferences()`: the Vite plugin that serves `#tenon/client-registry`.                                                                                                                |
| `admin/client-refs/collect-client-refs.ts` | `collectClientRefs()`: walks the static import graph of `tenon.config.ts` and resolves every `clientRef()` specifier to a file.                                                            |
| `admin/client-refs/scan-refs.ts`           | `scanModule()` and `scanExport()`: find the `clientRef()` calls of one module and mark the ones `adminBar` reaches.                                                                        |
| `admin/client-refs/module-syntax.ts`       | `parseModule()` and `describeModule()`: parse a script or Vue file and read its imports, exports and declarations.                                                                         |
| `admin/client-refs/resolve-import.ts`      | `resolveImport()`: skips Node built-ins and the package's own entries.                                                                                                                     |
| `admin/client-refs/check-site-styles.ts`   | `checkSiteStyles()`: rejects CSS and Vue `<style>` blocks in the admin bar's graph.                                                                                                        |
| `admin/client-refs/types.ts`               | `Resolver`, `ClientRef`, `Binding` and the AST aliases.                                                                                                                                    |
| `admin/client-refs/test-project.ts`        | Test helper: a temporary project and a relative-import resolver.                                                                                                                           |
| `admin/client-refs/client-modules.ts`      | `clientModules()`: keeps `.client` modules out of server builds and rejects server dependencies in browser builds.                                                                         |
| `admin/client-refs/client-module.ts`       | `isClientModule()`, `clientModuleId()` and `clientModuleExports()`: read a `.client` module's exports without running it.                                                                  |
| `admin/build.ts`                           | `adminInput()` and `adminChunk`: the admin's client input.                                                                                                                                 |
| `admin/favicon.ts`                         | `findFavicon()` and `faviconDefine()`: the host favicon as a Vite define.                                                                                                                  |
| `admin/html.ts`                            | `adminHtml()`: the standalone admin page, with `noindex`.                                                                                                                                  |
| `admin/seo-routes.ts`                      | `siteRoutes()`: `/sitemap.xml`, `/robots.txt`, `/llms.txt` and the OAuth discovery paths, minus those turned off or served by a host file in `public/` or a route folder.                  |
| `astro/index.ts`                           | `tenonCms()`: routes, aliases, middleware, preview script and injected types.                                                                                                              |
| `astro/route.ts`                           | The `/_tenon` route.                                                                                                                                                                       |
| `astro/middleware.ts`                      | Sets `Astro.locals.tenon` to the instance of the request's user, and `locals.locale` and `locals.path` (the path without the locale prefix).                                               |
| `astro/admin.astro`                        | The admin page.                                                                                                                                                                            |
| `astro/cloudflare/route.ts`                | With `@astrojs/cloudflare`: passes `/_tenon` to the CMS object.                                                                                                                            |
| `astro/cloudflare/middleware.ts`           | With `@astrojs/cloudflare`: sets `Astro.locals.tenon` to the client over the CMS object, and `locale` and `path`.                                                                          |
| `cloudflare/index.ts`                      | `durableObject()` and `tenonObject()`: the CMS inside a Durable Object.                                                                                                                    |
| `libsql/index.ts`                          | `libsql()`: the `database` on a SQLite file, `:memory:` or Turso.                                                                                                                          |
| `sqlite/index.ts`                          | `sqlite()`: the `database` on `node:sqlite`, a SQLite file or `:memory:`.                                                                                                                  |
| `postgres/index.ts`                        | `postgres()`: the `database` on a Postgres server.                                                                                                                                         |
| `pglite/index.ts`                          | `pglite()`: the `database` on PGlite.                                                                                                                                                      |
| `pglite/lock-folder.ts`                    | `lockFolder()`: the `tenon.lock` of a PGlite folder.                                                                                                                                       |
| `cloudflare/object-client.ts`              | `createObjectClient()`: `createRequestClient()` over the object's stub, on the request's origin.                                                                                           |
| `cloudflare/object-stub.ts`                | `cmsObjectStub()`: the stub of the CMS object, in the jurisdiction and with the location hint of `durableObject()`.                                                                        |
| `cloudflare/media-cache.ts`                | `withMediaCache()`: keeps public media files in `caches.default`, for visitors only, as long as their `Cache-Control` says. Off with a media `read` rule.                                  |
| `nuxt/index.ts`                            | The module: aliases, handlers, admin entry and page, preview plugin, types and libsql tracing.                                                                                             |
| `nuxt/runtime/composables.ts`              | `useTenon()`: the client's read methods in `useAsyncData`, in the route's locale, with preview drafts merged in. `useLocale()`, `useLivePreview()`, `useAlternates()` and `useTenonSeo()`. |
| `nuxt/runtime/server/site.ts`              | Server middleware: puts `cms.site.url` and `cms.localization` on `event.context`. The composables copy them into the payload during SSR.                                                   |
| `nuxt/runtime/components/link.ts`          | `TenonLink`: `Link` with `NuxtLink` as `as`.                                                                                                                                               |
| `bytes-imports.ts`                         | `bytesImports()`: `?bytes` imports as a `Uint8Array`, inlined in the bundle. Seeds upload files with it on every host.                                                                     |
| `components.ts`                            | `tenoncms/components`: `imageAttrs()`, `pictureAttrs()`, `linkAttrs()` and `editBlock()`, shared by the components.                                                                        |
| `vue/index.ts`                             | `tenoncms/vue`: `Image`, `Picture`, `Link`, `Blocks`, `useBlockEdit()` and `Richtext`.                                                                                                     |
| `vue/image.ts`                             | `Image`: a populated `image` field as `<img>`.                                                                                                                                             |
| `react/index.ts`                           | `tenoncms/react`: `Image`, `Picture`, `Link`, `Blocks`, `Richtext` and `Seo`, with `react/primitive.ts` for `as` and `asChild`.                                                            |
| `astro/components/`                        | `tenoncms/astro/components`: the same, and `Seo`, as `.astro` files.                                                                                                                       |
| `vue/primitive.ts`                         | `primitiveProps` and `renderPrimitive()`: `as` and `asChild`.                                                                                                                              |
| `vue/link.ts`                              | `Link`: a populated `link` field. A component `as` gets internal paths as `to`.                                                                                                            |
| `vue/blocks.ts`                            | `Blocks` and `useBlockEdit()`: a component per `blockType`, `data-cms` values by block index, and the main image.                                                                          |
| `nuxt/runtime/plugin.ts`                   | Loads the localization config into the payload, then starts the preview runtime in the browser.                                                                                            |
| `nuxt/runtime/server/handler.ts`           | The `/_tenon` handler. It calls `#tenon/server-cms`: the config, or `local-cms.ts`.                                                                                                        |
| `nuxt/runtime/server/admin.ts`             | Serves the admin page from `#tenon/admin-html`.                                                                                                                                            |
| `vite/index.ts`                            | `tenonAdmin()`: the admin entry and `#tenon/admin-html` for frameworks without an adapter.                                                                                                 |
| `dev-auth.ts`                              | `developmentAuth()` and `developmentOrigin()`: the development auth origin of the listener.                                                                                                |
| `nitro-jobs.ts`                            | `JOBS_TASK` and `withJobsTask()`: the Nitro jobs task and its every-minute entry.                                                                                                          |
| `astro/jobs-interval.ts`                   | `startJobsInterval()`: runs the due jobs every minute in the Astro process.                                                                                                                |
| `cloudflare/arm-alarm.ts`                  | `armAlarm()`: moves the Durable Object alarm forward, never back.                                                                                                                          |
| `nuxt/lib/setup-admin.ts`                  | `setupAdmin()`: the admin's Vite entry, `#tenon/admin-html` and routes in Nuxt.                                                                                                            |
| `nuxt/lib/remove-admin-chunks.ts`          | `removeAdminChunks()`: keeps the chunks only the admin reaches out of Nuxt's client manifest, which ends up in the server bundle.                                                          |
| `nuxt/lib/on-demand-chunks.ts`             | `onDemandChunks()`: keeps the admin bar, the live preview and the client registry out of the prefetch links of Nuxt's pages.                                                               |
| `nuxt/lib/database-packages.ts`            | `libsqlBinaries()` for the `traceInclude` of Nitro 2, `databasePackages()` for the `traceDeps` of Nitro 3.                                                                                 |
| `nuxt/lib/handlers-folder.ts`              | `handlersFolder()`: `server` on Nitro 2, `nitro3` on Nitro 3.                                                                                                                              |
| `nuxt/lib/cloudflare.ts`                   | `setupCloudflare()`: the CMS object on Nitro's Cloudflare presets, and the local copy in `nuxt dev`.                                                                                       |
| `nuxt/runtime/server/object.ts`            | `CmsObject`, which the Worker entry exports.                                                                                                                                               |
| `nuxt/runtime/server/object-handler.ts`    | The `/_tenon` handler of a Cloudflare build: passes the request to the object.                                                                                                             |
| `nuxt/runtime/server/local-cms.ts`         | The CMS of `nuxt dev` on Cloudflare, on a SQLite file.                                                                                                                                     |
| `nuxt/lib/page-cache.ts`                   | `setupPageCache()`: the middleware and the plugin of the page cache, and the build id.                                                                                                     |
| `nuxt/runtime/server/page-cache.ts`        | The middleware of the page cache: serves a stored page, or puts the key on the event.                                                                                                      |
| `nuxt/runtime/server/object-page-cache.ts` | The same on Cloudflare, with the CMS object as the source of the content version.                                                                                                          |
| `nuxt/runtime/server/page-cache-store.ts`  | The Nitro 2 plugin of the page cache, from `nitroPageCache()`.                                                                                                                             |
| `nuxt/runtime/nitro3/`                     | The handlers and middleware of `runtime/server/` for Nitro 3 and h3 v2, under the same file names.                                                                                         |
| `astro/page-cache.ts`                      | The `post` middleware of the page cache, from `cachedPage()`.                                                                                                                              |
| `astro/cloudflare/page-cache.ts`           | The same with `@astrojs/cloudflare`: the CMS object answers, and `waitUntil` keeps the Worker alive.                                                                                       |
| `build-id.ts`                              | `buildIdDefine()`: the Vite `define` of the build id, for the page cache.                                                                                                                  |
| `vite/has-cloudflare-plugin.ts`            | `hasCloudflarePlugin()`: whether the Vite config holds `@cloudflare/vite-plugin`.                                                                                                          |

Files the host compiles (`route.ts`, `middleware.ts`, `astro/page-cache.ts`, `astro/cloudflare/`, `admin.astro`, `nuxt/runtime/`) ship as `.ts` source in `dist/`. Server runtime files of Nuxt MUST NOT import `#imports`. `runtime/server/` imports from `h3` (v1), and `runtime/nitro3/` from `nuxt/server` or `nitro/h3`. A change to a handler MUST go into both folders. The admin path MUST NOT be `/` or sit under `API_BASE`. Builds keep core external in SSR, because bundling it breaks libsql's native binding; Nitro 2 also needs the libsql binaries in `traceInclude`. Workers have no native bindings and bundle core. Nuxt's server runtime files run untranspiled under Nitro 2, so they MUST stay free of TypeScript syntax (`nuxt/server-runtime.test.ts`).

Nuxt reads accept reactive options and document IDs. Their `useAsyncData` keys follow the options and route, so reused pages update on navigation. `useAsyncData` runs a read again for every component that calls it, also with the same key, so the client shares equal reads during SSR (`shareReads`). In the browser it MUST NOT, because a refresh has to reach the CMS. `useAlternates()` shares the page's published translation URLs with `useLocale().switchLocalePath()` and `switchLocale()`; a missing translation leads to the target locale's homepage. Render the header after the page's read resolves, and compute head metadata from the reactive document.

Config values that pages need MUST NOT cost a call to the CMS during SSR, because on Cloudflare that is a call to the CMS object. `nuxt/runtime/server/site.ts` takes them from `#tenon/config`, which works in the Worker too. They cannot go into the build: `tenon.config.ts` MAY call `useRuntimeConfig()`, so it only runs in the server. With `ssr: false`, nothing fills the payload, and the browser fetches `GET /_tenon/localization` once.
