# templates

The starters of `create-tenoncms`. It downloads this folder with giget. `index.json` lists what the prompts offer; a target lists its databases and storages, the first being the default. A target also lists its `images`, the first being the default. A target also lists its `emails`, the first being the default.

## Layers

It copies these folders into the project, in order. Later files overwrite earlier ones:

1. `<framework>/<template>/`: the content, pages and framework config.
2. `_targets/<target>/`: shared by every framework.
3. `<framework>/_targets/<target>/`: the framework's own files, if any.
4. `_databases/<database>/`, or `_targets/<target>/_databases/<database>/` when the target has its own version (Vercel: a libSQL URL MUST be set, and Postgres attaches its pool).
5. `_storages/<storage>/`, with the same override. `r2` uses API keys; Cloudflare's own version uses the bucket binding.
6. `_images/<provider>/` for the image provider, with the same override. `none` has no folder. `ipx` adds the `ipx` package.
7. `_emails/<adapter>/` for the email adapter, if any, with the same override. `none` has no folder. `smtp` adds `nodemailer` and the `email` block. `cloudflare` adds the `email` block with an API token; Cloudflare's own version uses the binding and adds `send_email` to `wrangler.jsonc`.
8. `_auth/<method>/` for each sign-in method that has one. Only `passkey` does: its `package.json` adds `@better-auth/passkey`.

`package.json` files are merged: a layer adds or replaces `scripts` and dependencies. `tenoncms: "latest"` becomes the current version.

In `wrangler.jsonc` (Cloudflare), every `tenon-site` becomes the project's name as a Worker name (`toWorkerName()`): the Worker and the bucket `<name>-media`.

## Targets per framework

- `_targets/cloudflare/` holds the one `wrangler.jsonc` with the CMS object, the bucket and the Images binding. Each framework's layer adds its `main` through `part.json`: Astro `src/worker.ts`, TanStack Start `src/server.ts`, standalone `server.ts`. Nuxt adds none, because Nitro writes the Worker's config from it.
- TanStack Start and standalone run on Nitro on Node and Vercel, and on `@cloudflare/vite-plugin` on Cloudflare. So `nitro` sits in `tanstack/_targets/{node,vercel}/package.json` and `standalone/_targets/{node,vercel}/package.json`, not in the starters.
- TanStack pages read through `cmsForRequest()` from `src/cms.ts`, which each target provides: `cms.withSession(getRequest())` on Node and Vercel, which also sets the status of a refused API key, `createObjectClient()` over the CMS object on Cloudflare. The Cloudflare layer also replaces `src/routes/[_]tenon.$.ts`, `vite.config.ts` and `tsconfig.json`.
- Nuxt on Cloudflare starts with `nuxt dev --dotenv .dev.vars`, because Nuxt reads `.env` by default.

## part.json

A layer's `part.json` is not copied. It says what the layer adds:

- `files`: per file, `imports`, `setup` (statements after the imports), `options` lines and `media` lines. The `media` lines of the storage and image layers go into one `media: { … }` option. They replace the file's `// @tenon-imports` and `// @tenon-options` lines. `// @tenon-env` (in `astro.config.ts`) gets the env schema, `// @tenon-runtime-config` (in `nuxt.config.ts`) the keys of `runtimeConfig`. A file without blocks (`"nuxt.config.ts": {}`) only gets its markers filled. The Cloudflare `wrangler.jsonc` has a `// @tenon-options` marker for `main` and the email binding.
- `env`: the variables the code reads as `$NAME`, with `example`, `default`, `optional`, `url` and a `comment`. In Astro (`envModule` in `index.json`) `$NAME` is imported from `astro:env/server`. In Nuxt (`runtimeConfig`) it reads `useRuntimeConfig()` from `nuxt/server`: `$DATABASE_URL` becomes `config.databaseUrl`, its default goes into `nuxt.config.ts`, and the env files name it `NUXT_DATABASE_URL`. Elsewhere it reads `process.env`.
- `ignore`: lines for `.gitignore`.
- `builds`: dependencies whose install scripts MUST run, such as `esbuild` and `workerd`. With pnpm, they go into `allowBuilds` of `pnpm-workspace.yaml`, because pnpm refuses an install with unapproved builds. With npm, they go into `allowScripts` of `package.json`, because npm 11.20 skips unapproved install scripts and warns. A local smoke run MAY miss a new one: the store can hold a copy built for the repository. CI starts with an empty store.

Every project gets `secret: $TENON_SECRET` (`SECRET_PART`) and `site: { url: $TENON_SITE_URL, name }` (`sitePart()`), with `TENON_SITE_URL` commented out in the env example. The sign-in methods have no `part.json`: several methods share one `auth` block, so `authPart()` in `packages/create-tenoncms/src/stack.ts` writes it. Password alone writes nothing, besides on a framework with `headless` in `index.json` (standalone): its `auth` block always has `baseURL: $TENON_CMS_URL`, with `TENON_CMS_URL` commented out in the env example. Unset, the CMS runs on one origin as before. The variables go into `.env.example` (`envFile` of the target, `.dev.vars` on Cloudflare), and a copy with a random `TENON_SECRET` becomes the real file.

Astro and Nuxt read `admin.path` from `tenon.config.ts`, and standalone's `server.ts` reads `cms.adminPath`. The TanStack route file (`src/routes/admin.$.ts`) MUST match `admin.path`.

## README

Each starter has a `README.md`. The scaffolder replaces its `<!-- @tenon-setup -->` with the site name, the stack, the variables to set and how to start (`readmeSetup()` in `packages/create-tenoncms/src/next-steps.ts`). The CLI prints the same notes from `setupNotes()`. The rest of the README belongs to the starter: the files to change first and the next steps. A starter's README MUST name its own files, so each framework has its own.

## .mcp.json

Core leaves the agent tools off. Unless the user answers no (`--no-mcp`), the scaffolder writes `mcp: true` to `tenon.config.ts` (`MCP_PART` in `packages/create-tenoncms/src/stack.ts`) and a `.mcp.json` that registers `npx tenon mcp --url <dev URL>`, so a coding agent can write content through the running dev server. The CLI and the project's README print the one step left, `npx tenon login <dev URL>` (`agentNote()` in `next-steps.ts`). The TanStack route `[.]well-known.$.ts` stays either way: it hands the request to the CMS, which answers `404` without `mcp`. The dev URL depends on the framework and the target. A framework's `devUrl` in `index.json` is the default, and `devUrlByTarget` replaces it for a target. TanStack Start and standalone listen on 3000 with Nitro (Node and Vercel) and on Vite's 5173 with `@cloudflare/vite-plugin`. Every framework MUST have a `devUrl`, and a URL MUST change when a starter sets another port.

## minimal, blog and website

`minimal`, `blog` and `website` (Astro, Nuxt and TanStack Start) share one look: a `site.css` with `light-dark()` colors. `blog` and `website` add a `ThemeSwitch` in the header. Each starter's `site.css` and `ThemeSwitch` are the same file in all three frameworks, so change them together. Standalone has no site: its `minimal` is the admin alone, and its `blog` adds the collection.

`minimal` is one static page and an empty `tenon.config.ts`. It reads only the site title from the `general` global. Its `site.css` keeps the classes of that page; the system setting picks light or dark.

The `website` starter is the same site in each framework. Its `cms/blocks.ts`, `cms/seed.ts`, `tenon.config.ts` and `site.css` differ only in the paths and component names they mention. A change to one MUST go to all three.

- The seed passes `cms.site.name` through `siteName()`, a function with a return type. Reading `cms` inside `defineCms()` directly makes TypeScript lose the config's types.
- The seed image is `cms/seed.webp`, imported with `?bytes`. The adapters inline it in the server bundle, so it uploads on every host, Workers included. Its caption credits the photo on Unsplash.
- The theme switch sets `data-theme` on `<html>` and keeps it in `localStorage`. A script in the head sets it before the first paint, so React (`suppressHydrationWarning`) and Vue find it already there.
- One catch-all route renders every page by `path`; `/` is the page with the slug `index`. The hero's links are plain `<a>` elements, because a link such as `/admin` is no route of the app.

## Checks

A new template MUST work with each database and storage of its targets. Locally run `pnpm tarball`, then `pnpm smoke:templates <framework> <target> [database] [storage] [template] [auth]`, where `auth` is the `--auth` list. CI runs the jobs of `scripts/template-matrix.mjs`; each framework runs once with `passkey,magic-link` and no password. A pull request that only changes `docs/`, `dev/`, `examples/` or top-level Markdown files skips them.

Renovate (`.github/renovate.json`) groups the dependency updates of `templates/` into one weekly PR, so the starters stay current and CI shows what breaks.
