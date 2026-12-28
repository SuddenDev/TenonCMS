# Gotchas

Each of these cost a debugging round. Check here when something behaves strangely.

## Build, dev servers and adapters

**Bundling and native code**

- Nitro rewrites `typeof window` to `"undefined"` as plain text, even inside strings. Keep browser-only code out of server bundles.
- Nitro's Rolldown build of a Nuxt app's SSR chunk can drop the body of a brace-less `for (…) if (…) x;` once it inlines a constant and folds the `if`. The chunk then fails to parse (`Unexpected token 'const'`). Braces do not help, because core's tsdown build strips them. Avoid a loop whose only statement is an `if` that can fold, in code that pages import (`filter()` first).
- Nitro 2 (Nuxt) does not transpile files under `node_modules`. An installed tenoncms ships `nuxt/runtime/server/*.ts` as source, so those files MUST contain no TypeScript syntax (no type annotations, `type` or `as`); let h3's `defineEventHandler()` infer the types. `server-runtime.test.ts` checks it. Linked examples do not show the error, because their path has no `node_modules`.
- libsql loads its native binary (`@libsql/<platform>`) with a dynamic require, on import of the Node entry. The dialect imports it only for file URLs; remote URLs use `@libsql/client/web`.
  - If Vite bundles core, the binding breaks. That is why the Astro adapter and `tenonAdmin()` set core external in builds. Dev does not bundle, so core stays internal there.
  - Nitro 2 (Nuxt 4) does not trace the binary, so the Nuxt module adds it by hand. Nitro 3 traces it on its own, but the Nuxt module lists the database packages in `traceDeps`, or Nitro bundles their JavaScript.
- In Nuxt, only Nitro bundles `tenon.config.ts`, so a Vite plugin of the app never sees its imports. A plugin for those imports (`?bytes`, `.client` modules) MUST go into Nitro's `rollupConfig.plugins`. Nuxt 5 builds Nitro with Vite, whose asset plugin takes `.png?bytes` first. So the plugin MUST also be in `vite.plugins` for the environment `nitro`. `addVitePlugin()` leaves that environment out.
- Nuxt on Nitro 3 wraps `event.req` in a proxy when the request has a body. Code that needs a real `Request`, like the `fetch` of a Durable Object stub, fails with `Invalid URL: [object Request]`. Pass `new Request(req.url, req)`.
- `nuxt/server` only resolves inside Nuxt's server build. The crawl for `.client` modules MUST NOT follow it (`LEAVES` in `client-refs/resolve-import.ts`), or the import protection of Nuxt fails the build.
- `tsdown` `copy` with a directory `from` nests that directory under `to`. Use the parent as `to`.
- Build on the OS and CPU you deploy to. libsql ships one binary per platform.
- esbuild (wrangler) reads the nearest `tsconfig.json` of each file. In this repo that applies core's `paths` to `packages/core/dist`, so `tenoncms/media/default` resolves to `src/` and pulls in IPX and sharp. Pass `--tsconfig tsconfig.json` to wrangler. Published installs ship no tsconfig and are not affected. Vite builds (the Astro adapter on Cloudflare) do not read `paths`.
- `wrangler deploy` cannot create an R2 bucket on an account without R2. It skips the bucket, treats the binding as inherited, and the first deploy fails with `inherit binding 'MEDIA' is invalid: previous version does not have binding named 'MEDIA'`. Enable R2 in the Cloudflare dashboard first (`wrangler r2 bucket list` answers code 10042 until then).
- Nitro 2 (Nuxt 4) and Nitro 3 differ for tasks: Nitro 2 reads `experimental.tasks` from its config in `nitro:config`; Nitro 3 modules set `nitro.options` in `setup()`. Both import a task handler as is, so a handler path MUST be absolute (or a virtual id), never relative to the project.
- `@cloudflare/vite-plugin` builds the Worker before the client, and without Nitro's `sharedConfigBuild` Vite gives each environment build its own plugin instances. `tenonAdmin()` inlines the client's admin page into the Worker, so its plugin is `sharedDuringBuild` and sets a `builder.buildApp` that builds the client first. A Worker build without the page fails with "ran before the client build". In dev the Cloudflare plugin loads the Worker from its own `configureServer`, so ours runs `pre`.
- `wrangler`'s platform proxy (Nitro 2's dev server, `getPlatformProxy()`) warns "You have defined bindings to the following internal Durable Objects" for `CMS`. In `nuxt dev` that is expected: the module never calls the binding there.
- Cloudflare creates a Durable Object near the first request it ever gets and never moves it. A site for Germany ran its CMS object in San Jose that way, and each call from the Worker cost 150 ms. `durableObject({ jurisdiction, locationHint })` sets the place, and every call MUST get the stub from `cmsObjectStub()`, never from `env.CMS.getByName("cms")`. A jurisdiction holds its own object, so a change starts with an empty CMS.
- Local workerd throws on `namespace.jurisdiction()` (`Jurisdiction restrictions are not implemented in workerd`). `cmsObjectStub()` uses the plain namespace for that one error.
- SQLite in a Durable Object binds at most 100 parameters per query (local SQLite: 32766). A multi-row insert or an `IN (…)` list of values fails with `too many SQL variables`. Pass a list as one JSON parameter with `inIds()`, and size batches by parameters, as the import does.
- A Durable Object that has set an alarm has the table `_cf_KV`. Any introspection that reads every table (`pragma_table_info`, `pragma_index_list`) fails with `SQLITE_AUTH`. The dialect skips `_cf_` tables; a new tool that introspects MUST do the same.
- The adapters read `admin.path` from the source of `tenon.config.ts` at startup and write an env var's value into the build. A changed `TENON_ADMIN_PATH` (or any env var the path reads) needs a rebuild, and a dev server restart. The TanStack route file does not follow it: rename it.
- TanStack Router treats a route file that starts with `_` as a pathless layout, so `_tenon.$.ts` never matches `/_tenon`. Name it `[_]tenon.$.ts`.
- Nuxt transpiles tenoncms, so Vite's dev server does not pre-bundle what core imports. A package that is pre-bundled for another reason (Nuxt UI pre-bundles `@tiptap/core`) then meets a raw one, with two copies of `prosemirror-model`: `Can not convert <…> to a Fragment (looks like multiple versions of prosemirror-model were loaded)`. One installed copy does not help. The Nuxt module adds `tenoncms > <package>` to `optimizeDeps.include` for the packages that MUST share a copy. Builds and SSR are not affected.
- `tenoncms` has an `imports` field (`#tenon/client-registry`, `#tenon/richtext-renderer`). Vite's resolver therefore throws `Missing "#x" specifier in "tenoncms" package` for any other `#` import inside the package that no alias or `enforce: "pre"` plugin resolves first. `#tenon/config`, `#app` and `#components` work through aliases, `#tenon/admin-html` through a virtual module. A new `#` import inside core needs the same, and so do tests that `vi.mock()` it.

**Watchers and build output**

- `tsdown --watch` MUST run with `--no-clean`, or Nitro rebuilds while `dist/` is empty and logs ENOENT.
- Never run `build:packages` while a watcher runs. The core build deletes `dist/`, including `dist/admin`.

**Dev servers**

- Dev servers bind `[::1]`, and `curl localhost` hits them first. Test a production build on `HOST=127.0.0.1`, another port and its own `DATABASE_URL`. Otherwise you test a leftover dev server and write into its database.
- A build runs migrations against `DATABASE_URL`. Build with a temp database, never the deployed one.
- A leftover Astro daemon or `cms.db` makes sign-up return 403, because only the first user may sign up. Astro 7 `dev` and `preview` run as daemons: stop them with `npx astro dev stop` and `npx astro preview logs`.
- `astro preview` does not load `.env`. The script runs it through `node --env-file-if-exists=.env`.
- `nuxt preview` runs with its working directory in `.output/`, so a relative `file:./cms.db` lands in the build output and gets wiped. Use absolute paths.
- A leftover service worker on `localhost:3000` from another project can hijack navigation. If a page works in incognito but not normally, check DevTools, Application, Service workers.
- `configureServer` also runs during `vite build` (TanStack and Nitro). Check `this.environment.config.command === 'serve'`.
- TanStack Start fails with `multiple entries detected` on a second client entry. `tenonAdmin()` clears the admin chunk's entry flag before Start reads it.
- TanStack Start streams HTML. Use `grep -a` on curl output, or grep treats it as binary and prints nothing.

**Typechecking**

- `astro check` does not find `@astrojs/check` under Astro 7. Use `astro sync && tsc --noEmit`.
- `tsc --noEmit` in the Astro example never checks `.astro` frontmatter. To test `App.Locals` typing, use a `.ts` file.
- Nuxt: use `nuxt typecheck`. Plain `vue-tsc --noEmit` with Nuxt's reference-only tsconfig checks nothing.
- Nuxt's generated route types import every server handler into the app project. Server runtime files in a module MUST import from `h3`, not `#imports`.
- The d.ts build needs explicit types on the Nuxt module (`NuxtModule<Options>`), and `@nuxt/schema` must be a peer or its types get inlined. Nitro hook types come from `import type {} from '@nuxt/nitro-server/augments'`.
- Kysely 0.29 exports `Migrator` from `kysely/migration`, not from `kysely`.

**Dependencies**

- `vue-tsc` is pinned to `3.3.11`. From 3.3.12, an imported binding inside an arrow function in a template fails with `Property 'value' does not exist` ([vuejs/language-tools#6305](https://github.com/vuejs/language-tools/issues/6305)). Unpin it in `packages/admin`, `packages/plugins` and `examples/nuxt` once that is fixed, and remove its rule from `.github/renovate.json`.
- taze skips exact pins. Move these by hand with their partner:
  - `@nuxt/nitro-server` in core MUST match `nuxt`. Since Nuxt 4.6 it supplies the Nitro types; a mismatch fails with `Property 'externals' does not exist on type 'NitroConfigFallback'`.
- `better-auth`, `@better-auth/api-key` and `@better-auth/passkey` MUST share one caret range, the peer range of `@better-auth/passkey` in core included. They release together, and each plugin requires the same `better-auth` and `better-call`. A pinned plugin next to a ranged `better-auth` gives npm users an `ERESOLVE overriding peer dependency` warning for `better-call`. Renovate leaves peer ranges alone, so a better-auth major MUST move the peer range by hand.
- pnpm 12 refuses packages published less than a day ago (`minimumReleaseAge`). Right after an update, install can fail with `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`. Wait a day, or run `pnpm clean --lockfile && pnpm install` to resolve older versions.
- pnpm 12 runs dependency build scripts only for packages listed in `allowBuilds` in `pnpm-workspace.yaml`.
- pnpm 10 cannot switch itself to pnpm 12 through `packageManager` (`ENOEXEC`). Install pnpm 12 globally.

**Docs site**

- A production build of the docs bundles only the components that markdown names and global components. Markdown resolves `:::field` to `ProseField` at render time, so an override of a Nuxt UI prose component MUST be global (`ProseField.global.vue`). Otherwise the page ships a raw `<ProseField>` tag. `pnpm dev:docs` bundles every component and hides this, so check with `pnpm --filter @tenoncms/docs generate`.

**Shell**

- zsh: quote paths like `[slug].vue`, or the glob silently matches nothing.
- `tsc` colors its output in some shells, so `grep "error TS"` can match nothing. Use `tsc --noEmit --pretty false`.

## Types

- A generic parameter with a default (`C = {}`) makes context-sensitive functions in the argument fall back to implicit `any`. `CmsOptions` intersects `collections` with a plain record inside `NoInfer` to give inline hooks a contextual type.
- Hooks in presets type `data` as `any`. With `Record<string, any>`, a spread with a computed key is not assignable to a typed collection's data. Their `collection` argument MUST stay optional, or hook types reject them.
- Generic inference skips excess property checks. Option objects like `populate` need `Exact` to reject unknown keys, and tests of field options use `satisfies Fields`.
- `keyof never` is every key, so `Exact<P, never>` would accept anything. `Exact` maps an object under a `true`-only key to `never`.
- Recursive read types hit TS2589 on an untyped schema (the admin's) without the wide-schema guard. The HTTP schema mapping crashes `vue-tsc` with a stack overflow without its own guard.
- Do not reshape the read result types without checking **both** `pnpm typecheck` and `tsdown`. One shape hits TS2589 in the tests, another builds fine but makes the declaration build run out of memory.
- `defineCms()` MUST return the named interface `CmsInstance`, and `useTenon()` the named interface `TenonReads`. An inferred or aliased type is written out in full in a declaration, with the schema in every method: `declaration: true` fails with TS7056, and `nuxt typecheck` runs out of memory on the second run. It is incremental (`.nuxt/cache/typecheck`) and writes the declaration of `tenon.config.ts` only when a dependency changed, so a clean run passes. `cms/instance.test.ts` and `integrations/nuxt/declaration.test.ts` check it.
- The client's `findOne` calls `find` with explicit type arguments. Casting the result instead makes TypeScript compare two deferred read types (TS2589). The Nuxt composable passes options as `never` for the same kind of reason.
- A `defineCms({ ... } as never)` call infers the media type as `never`, and distributive conditionals then hit TS2589. Keep the media type check non-distributive and apply it to the return value.
- Typing the auth plugins with better-auth's `passkey()` breaks the declaration build (`defineCms` cannot be named without `@simplewebauthn/server`). Cast it, and destructure `plugins` out of the host options first, or the spread intersects both types into `never`.
- `defineCms()` infers literal locales through a `const` type parameter. The locale type is `never` without `localization` and `string` for an untyped instance. Check both builds after changing read options or locale metadata.
- A callback on a read result (`docs.map((doc) => …)`, `filter`) makes TypeScript instantiate the read type again. With `Simplify` around `Resolve`, a collection with a group, array or blocks field hits TS2589 there. Only the types that wrap `Resolve` simplify. Type tests MUST include such a callback, because property access alone does not trigger it.
- `Extract<X, Fields>` on a nested level of a type that follows shared blocks overflows the stack in `tsc`: it makes TypeScript check the endless type against `Fields`. Use `Replace` inside, and `Extract` only at the top.
- A shared block MAY contain itself, so a type that walks the block definitions never ends on its own. `BlockOf<"name">` stops six levels down: it does not find a block nested deeper by its name.
- `@ts-expect-error` covers the next line only. When the formatter wraps a call, the directive MUST sit directly above the line with the invalid value.

## Server, data and HTTP

- PGlite has one connection, like `:memory:` libsql. The same rule applies.
- `seed` and `onInit` run inside the start gate, and the seeds inside one transaction. They MUST use the `cms` they get. The instance from `defineCms()` waits for the gate, so calling it from a seed never returns.
- `onInit` runs on every cold start. On serverless that can be every request, so it MUST be cheap and safe to repeat.
- `cms.import()` skips hooks, validation and webhooks on purpose. Derived data (a search index, a redirect cache) is rebuilt in `afterImport`, not in `afterChange`.
- In development without `auth.baseURL` or `site.url`, better-auth's `baseURL` is dynamic. A direct `auth.api` call without `headers` then throws `Dynamic baseURL could not be resolved` until a fallback exists, which the first request or `__TENON_DEV_ORIGIN` sets. The CLI and server scripts make no request, so a requestless call MUST bind an origin first (`core.bindOrigin()`, as `cms.users` does). Passing headers instead is wrong: `checkCreate()` treats a call with headers as a request and asks for a session. Tests run with `NODE_ENV=test`, which has no dynamic `baseURL`, so they stub `NODE_ENV=development` to cover this. The first origin stays, so a `cms.users` call before any request leaves `http://localhost` as the fallback.
- better-auth's `mcp()` plugin throws `Invalid URL` on every auth call, `cms.users` included, when better-auth has no base URL. Core appends it only when `oauthOrigin()` gives an origin.
- An OAuth access token is a JWT only when the agent names `resource` in its request. Without it, better-auth issues an opaque token, which `/mcp` answers with 401 again and again.
- The consent call wants better-auth's signed query string unchanged. The consent page sends back its own query as it is; a changed one answers 400.
- better-auth's migrations take no lock. Several instances on one fresh Postgres database (serverless cold starts) failed with `relation "session" already exists` until `migrate()` ran them inside its locked transaction. Keep them there.
- Kysely's `SqliteAdapter` takes no migration lock and says SQLite has no transactional DDL, so its migrator refuses a transaction. Several instances on one fresh Turso database failed with `UNIQUE constraint failed: cms_kysely_migration.name`. The libSQL dialect's adapter says SQLite runs DDL in a transaction (it does), so `migrate()` runs in a `write` transaction there.
- Vercel caps a request body at 4.5 MB. `s3()` is not affected: the browser uploads parts straight to the bucket. Storages that stream parts through the server (`local()`, `r2()`) would hit it, but `local()` fails there anyway, because the filesystem is read-only. Responses stream, so served files are not capped.
- On Postgres, raw SQL MUST quote better-auth's camelCase columns (`"updatedAt"`) and compare its booleans with `true` / `false`. `WHERE 1` and `IS ?` fail; use `TRUE` and `IS NOT DISTINCT FROM`.
- `cms.jobs.run()` MUST NOT run inside a hook, and the `cms` that hooks get has no `run()` for that reason. A task opens its own transactions, and the hook's open one blocks a single-connection database (`:memory:` libsql, PGlite, a Durable Object). Queue from the hook with `cms.jobs.queue()`; the job runs after the commit, on the next tick.
- Delivery of a job is at least once. A task longer than the lease (five minutes) can run twice, and a lease that expired on the last attempt fails the job without running it. Tasks MUST be safe to repeat.
- A scheduled publish or unpublish runs as the server (`overrideAccess`, no user), so the result has `updatedBy` `null` and no access rule runs when it fires. `schedule()` checks the `update` rule once, at scheduling time. Its jobs follow the `update` rule of the document, not the task's `access`, so a new code path that loads a job MUST go through `canAccessJob()`.
- `/jobs/run` exists only with `jobs.secret`. Without it, the route is 404 for a signed-in caller and 401 without a session, like any unknown path.
- `:memory:` libsql has one connection. Code inside a transaction MUST use the transaction handle, and hooks MUST call the `cms` they get, or the call blocks or fails with `TRANSACTION_ACTIVE`.
- Query parsers MUST build nested objects without a prototype. On a plain `{}`, a `__proto__` segment returns `Object.prototype` and the next write pollutes every object in the process.
- `JSON.stringify` turns functions in arrays into `null`. The schema endpoint strips `hooks` and `access`, but only from objects that look like a field, collection, global or block, so a field named `hooks` stays.
- A dangling relation id reads as `null` (single) or drops out of the list (`many`) with the default populate. Tests that check stored ids MUST read with `populate: false`.
- An empty nested object is sent as the path itself over HTTP. `select: { parent: {} }` is `{ id }` locally but the whole value over HTTP. The same goes for `populate`.
- Browsers compile the HTML `pattern` attribute with the `v` flag, so the server does too. `<textarea>` ignores `pattern`.
- Hono's `csrf()` only checks form-like content types. JSON is protected because browsers preflight it cross-origin, and CORS allows only the origin of `site.url`, or the origins of the `cors` option, on the content and admin bar routes. There such an origin can write as the signed-in editor.
- Without a session, a path that matches no public route answers 401, not 404. Test "route missing" cases with a session.
- consola writes to `process.stderr`, not `console.error`. Tests that assert a log spy on `process.stderr.write`.
- IPX prefixes ids with `/` and treats an undefined `getMeta()` as not found. The IPX storage strips the slash and returns `{}`.

## Access rules

- An access rule MUST run before the missing-document check. Otherwise a denied caller can tell missing ids from forbidden ones (404 versus 401).
- A group or a list item replaces its stored value as a whole. Fields inside it that the caller cannot read are put back before saving, or every save by a role without `read` would wipe them. The admin leaves such fields out of the payload for the same reason.

## Localization

- A localized query joins the locale table twice, next to the documents table, and the tables share column names. Qualify every condition and `ORDER BY`, or SQLite reports an ambiguous column. The query builder type is the same either way, so the compiler does not warn.
- The published perspective joins published locale rows only. `locales` lists published rows there and every row in the drafts perspective. In the published perspective, loading the locale document needs the shared row to be published, not the locale row.
- An unpublish keeps `data` and only clears `published_at`. Unpublish sets the draft from `data`, so a discard afterwards deletes the document, as for one that was never published. Do not reset `data` to `'{}'` there: unlocalized `unique` scans `data` of every row, and it keeps the slug reserved.
- A `locale` option throws for any locale when `localization` is missing, even on an unlocalized collection. With `localization`, an unlocalized collection ignores a valid one.
- Discarding in one locale keeps the shared draft, because another locale may have edited it. Only `{ all: true }` drops it. A draft save that leaves shared values unchanged MUST NOT create a shared draft, or it shows as a pending change in every locale.
- Hooks get the default locale for unlocalized documents too. Code that stores or compares a locale MUST check that the document has `locales` first, or it hides unlocalized data from lookups without a locale.
- `cms.update()` in a locale without a row creates one. A hook that re-saves other documents (like child paths) MUST skip those without a row in the locale, or each untranslated child gets an empty translation.
- A locale stored as `null` falls back like a missing one. Filters on a localized field use the same fallback rule as reads, so filter and value agree. `unique` uses it too.
- Removing a localized field from the schema moves its stored values from the default locale's row into the shared row, and a pending locale draft becomes a shared draft. Temporary demo fields leave data behind this way.
- Astro's static routes match unprefixed URLs only. With `routing`, every route outside the catch-all needs a prefixed variant.
- `useAlternates()` clears the shared alternates on dispose only when they still hold its own value, because the next page sets its alternates before the old page is disposed.
- A locale row MAY hold a full list or values by item id for the same field, until that locale saves again. Code that reads locale rows directly MUST go through `mergeLocale()` or `withLists()`, never walk the raw JSON as lists.
- `syncStructure` defaults to `true`, so existing localized documents with lists show the default locale's structure in every locale as soon as the feature runs. Their rows convert on their next save. Tests that expect a list per locale need `syncStructure: false`.

## Admin UI and admin bar

**Vue and components**

- `Object.assign(el, { dataset: ... })` throws, because `dataset` is a getter. Use `setAttribute`.
- `:name` on a `<slot>` sets the slot's name, not a prop. Pass a prop called `name` as `v-bind="{ name, field }"`.
- vue-i18n compiles messages. `{`, `}`, `@`, `$` and `|` are syntax. Write a literal one as `{'@'}`, and use `|` only between plural forms.
- Generated shadcn-vue components import icons from the icon library statically, which pulls every icon into the bundle. Replace them with the `Icon` component. The CLI also prepends a Google Fonts `@import` to the stylesheet (remove it). Run the CLI with `pnpm dlx shadcn-vue`: it is not a dependency, because its only runtime part, `tailwind.css`, is copied to `packages/admin/src/shared/shadcn.css`. Copy it again when a new component needs a newer version.
- The `Icon` component forces its own size, so a size class on it does nothing. Set a font size on its parent.
- The shadcn `CommandItem` throws outside a `CommandGroup`, and its check mark needs the `group-data-[state=checked]` variant, because reka sets `data-state`.
- `Icon` loads Lucide icons in groups, from the virtual module `virtual:tenon-icons`: one chunk with the icons the admin uses, and one per first letter with the others. Do not make a chunk per icon. Astro's manifest and Nitro's list of public files name every client file in the server bundle, so 2,181 icon files cost each site 390 KB there. Only current file names load. An old name of a renamed icon, which Lucide keeps only in its index, shows the question mark. The admin bar imports its glyphs one by one from deep paths.
- `watch(source, cb, { immediate: true, flush: "post" })` runs `cb` during setup, before the template ref exists. To act once a newly mounted element is there, watch the ref too.
- reka's `CollapsibleContent` keeps newly opened content `hidden` for a frame, and `scrollIntoView` on a hidden element does nothing. `FieldInput` waits until the field has a box.
- A `<fieldset>` is at least as wide as its content (`min-inline-size: min-content`). The shared `FieldSet` sets `min-w-0`; without it a long row title widens the form, and `scrollIntoView` scrolls the pane sideways, where the editor cannot scroll it back.
- `AlertDialogAction` closes the dialog before its own click handler runs. A dialog that treats closing as "cancel" MUST confirm with a plain `Button`.

**Styles**

- The admin's Tailwind scans only the admin's own source. HTML that a host or plugin writes gets only the utilities the admin itself uses, plus `.input` and `.btn`. Use inline styles for the rest.
- Tailwind scans comments in shared CSS too. The word "shadow" in a comment generates a `.shadow` class. Keep class-like words out of comments in scanned CSS.
- The first stylesheet on a page fixes the cascade layer order. Astro inlines the CSS of dynamically imported plugin chunks into the admin page, so the admin MUST prepend its own styles. Otherwise a plugin's Tailwind declaring layers first puts the admin's base layer above its utilities.

**Admin bar and shadow DOM**

- Chrome ignores `@property` and `@font-face` in a shadow root's stylesheet. Tailwind v4 initializes its ring, shadow, translate, border-style and animation variables with `@property`, so in the bar they compute to nothing. A PostCSS plugin unwraps the fallback. Web fonts do not load either, so the bar uses system fonts.
- Inherited properties (font, color, line height) reach a shadow root through its host and beat `:host` rules. The bar resets them with `all: initial` on one wrapper that holds both the bar and the portal target.
- reka portals teleport to `body` by default, outside the shadow root and its styles. Set the portal target on the config provider.
- The bar bundles its own Vue and runs on the host's pages. The admin build MUST compile Vue's production code (`process.env.NODE_ENV` is defined at build). A dev copy sets `globalThis.__VUE_HMR_RUNTIME__` over the host's, and the host's components stop updating in its dev server once an editor is signed in.
- A background Chrome tab fires no scroll events, animation frames or animations, and gets no real focus or key events. Test hiding on scroll, menus and keyboard in a foreground tab.
