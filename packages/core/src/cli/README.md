# cli

The `tenon` bin of `tenoncms` (also `tenoncms`): `backup`, `restore`, `prune`, `upgrade`, `login`, `logout`, `mcp`, `users` and `media`. The guide is [The CLI](../../../../docs/content/docs/3.cli/1.overview.md). Scaffolding is the separate `create-tenoncms` package.

It is its own build entry (`dist/cli/index.mjs`), so no host bundle includes it. It runs the host's `vite`, an optional peer dependency, and imports mostly what the package exports: the client, `readArchiveManifest()` and the archive types from `client/`, and `clientModules()` from `integrations/vite/`. `commands/users.command.ts` also imports two internal files with no server code: `translate()` from [admin/browser/text.ts](../admin/browser/text.ts) and `BUILT_IN_ROLES` from [users/roles.ts](../users/roles.ts).

## Follow a backup

`index.ts` → `commands/backup.command.ts` → `target.ts` → `cms.export()` or `client.exportLink()`

`index.ts` parses flags with `node:util` `parseArgs` (`allowNegative`, so `--no-media`) and runs one command. `--verbose` calls `enableVerbose()` (`ui.ts`) and replaces the global `fetch` with `traceFetch()` (`verbose.ts`), so every command logs its requests through `logDetail()`, and a failure prints the whole error with `util.inspect()`. `spinning()` then prints a plain line before and after the work, because an animated spinner would redraw over the log. `openTarget()` picks the target once:

- `--url` (or `TENON_URL`): `createClient()` over HTTP. Its `fetch` adds `x-api-key` (`--api-key`, `TENON_API_KEY`) or `Authorization: Bearer` with the session of `tenon login`, only for that origin, so presigned storage URLs get no second credential. It also sends that origin as `Origin`, which the CSRF check needs for a write without a JSON body, like the `DELETE` of a failed upload.
- Without a URL: Vite's `runnerImport()` loads `tenon.config.ts` like a server build. `clientModules({ server: true })` transforms `.client` modules, `bytesImports()` serves `?bytes` imports, and `astro:env/*` becomes `process.env` over the defaults of `env.schema` in `astro.config.*`. `.env` fills `process.env` first. Next to a `nuxt.config.*`, `nuxt-runtime-config.ts` loads it with `loadNuxtConfig()` of `@nuxt/kit` and sets a global `useRuntimeConfig()`, which `nuxt/server` exports there too: its `runtimeConfig` with the `NITRO_*` and `NUXT_*` variables over it, by Nitro's rule. A config that imports `cloudflare:*` fails with a hint to use `--url`.

A backup is a `full` archive unless `--content-only`. It writes `<file>.part` and renames it, so a failed download leaves no file. After the summary it asks `target.prune({ dryRun: true })` for content that the schema no longer has, and warns with the names. A failure of that call, as on an instance of an older version, is ignored.

## Follow a restore

`commands/restore.command.ts` reads the manifest locally (`readArchiveManifest()` on `openAsBlob()`), then checks: locally `cms.import(…, { dryRun: true })`, over HTTP `POST /import/check` with the manifest alone. Errors stop it before anything else is printed. Then it shows what the restore deletes, writes and skips, warns, offers a backup, asks with a default of No, and restores with `mode: "replace"`. Without a terminal it needs `--yes`.

The check always runs with `skipUnknown`, so the targets that the schema does not have come back as `unknown` and not as an error. The restore passes `skipUnknown` only with `--skip-unknown` or after `confirmSkip()` got a yes. `--yes` does not answer that question: on the wrong config, the skipped content would be lost.

## Follow a prune

`commands/prune.command.ts` → `target.ts` `openTarget()` → `cms.prune()` or `client.prune()`

It lists the rows of `prune({ dryRun: true })`, asks with a default of No, then prunes. `--dry-run` stops after the list. Without a terminal it needs `--yes`.

## Follow a recovery

`commands/users.command.ts` → `target.ts` `loadConfig()` → `cms.users.signInLink()`

`users recover` refuses `--url`: it needs the database, not a session, so it works when nobody can sign in. `users create` invites with `cms.users.invite()`, or with `--url` through `client.invites.create()` and the session of `tenon login`; `--password` calls `cms.users.create()`. The server builds the invite page from `admin.path`. The site's origin is `configuredOrigin()` of better-auth's `baseURL` (a string when `auth.baseURL` or `site.url` is set), else a question; only then does `users create` pass the page itself, from the answer and `cms.adminPath`.

`tenon login` opens the `verification_uri_complete` the server sends, which is `<admin.path>/device`. A 404 for the device code means the site has no device login (`admin: false`). `deliveryNote()` says whether the link was emailed; the link is printed either way.

`users list`, `deactivate`, `reactivate` and `remove` call the same-named `cms.users` methods, and refuse `--url` like `recover` (`localOnly()`). Deactivate and remove confirm first unless `--yes`; remove defaults to No. `formatUsers()` prints the list as a table and colors the status when `stdout.hasColors()`. The role prompt of `users create` is a select of `roleOptions()`: `cms.users.roles()` locally, the `roles` of `GET /schema` with `--url`. These commands and `--password` need no `site.url`; only a link does.

## Follow a regenerate

`commands/media.command.ts` → `target.ts` `loadConfig()` → `cms.media.regenerate()`, or `remoteClient()` → `regenerateRemote()`

Without `--url`, `media regenerate` renders with the project's provider and storage. With `--url`, `regenerateRemote()` lists the media library through the client and calls `client.media.regenerate()` once per file, as the admin does for its previews, so no request runs long on a host with a time limit. The deployed instance renders, which is the only way for a config that runs only on Cloudflare.

- A `404` of the regenerate route is either a file that was deleted since the listing or a provider that stores no variants. Reading the file tells them apart: the first is skipped, the second stops the run.
- Variants of files that no longer exist are removed by the local run only, because only `cms.media.regenerate()` without an id looks for them.
- `--force` passes `force: true`. `regenerateReport()` turns the counts into the spinner's message, plus a hint when images without a provider lack admin previews.

## Follow an agent's tool call

`index.ts` → `commands/mcp.command.ts` `serveBridge()` → `mcp/bridge.ts` `bridge()` → `mcp/site-remote.ts` `siteRemote()` → `POST /_tenon/mcp`

`tenon mcp --url <site>` is an MCP server on stdio for a coding agent. `index.ts` dispatches it before `p.intro()`, and `--verbose` stays off, because stdout carries the protocol. Its own messages and a failed `tools/list` go to stderr. It needs `--url` (or `TENON_URL`) and has no local mode and no `--api-key`.

- `serveBridge()` runs `serveStdio()` of the SDK with a low-level `Server` that answers the handshake itself, with `MCP_INSTRUCTIONS` of [mcp/instructions.ts](../mcp/instructions.ts). An agent therefore connects while the site is down or the user is not signed in.
- `siteRemote()` is an SDK `Client` on `<origin>/_tenon/mcp`. It connects on the first call and connects again after a failed one.
- `siteFetch()` signs each request with `originFetch()` of `target.ts`, the rule `remoteClient()` uses too: the credential goes to the site's origin only. It reads the session of `tenon login` on every request, so a login during a session counts. It turns a missing session, a `401`, a `403`, a `404` of the endpoint and an unreachable site into a `BridgeError` whose message says what to do. The SDK client passes that error through unchanged.
- `bridge()` lists the site's tools plus `upload_media`, and returns every failure of a call as a tool result with `isError`, so the model reads the message.
- `upload_media` is handled here. It runs only once the site's MCP endpoint has answered, through the connection `siteRemote()` keeps, so without `mcp` it fails like every other tool. `resolveUpload()` refuses a path outside the working directory, symlinks followed, before it reads the disk, and names `create_upload` of the site as the way for such a file. `uploader()` takes the type from `mimeType` or `typeOfFilename()` of [media](../media/README.md), a short list of extensions, then calls `client.media.upload()` and, with `alt`, `client.media.update()`.

The command ends when the agent closes stdin. Requests still running then get no answer.

## Files

| File                          | Role                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `index.ts`                    | Node check, flags, help, dispatch, exit codes                                           |
| `target.ts`                   | `openTarget()`, `loadConfig()`, `remoteClient()`, `originFetch()`, the archive download |
| `commands/prune.command.ts`   | `tenon prune`                                                                           |
| `credentials.ts`              | Sessions per origin in `$XDG_CONFIG_HOME/tenon/credentials.json` (mode 600)             |
| `nuxt-runtime-config.ts`      | `useRuntimeConfig()` for a Nuxt config: `@nuxt/kit`, then `applyEnv()`                  |
| `ui.ts`                       | Counts, bytes, file names, `answer()`, `spinning()`, `canAsk()`, `logDetail()`          |
| `verbose.ts`                  | `traceFetch()`: the request log of `--verbose`, without headers or query                |
| `commands/backup.command.ts`  | `tenon backup`                                                                          |
| `commands/restore.command.ts` | `tenon restore`                                                                         |
| `commands/login.command.ts`   | `tenon login` (device flow, RFC 8628 polling) and `tenon logout`                        |
| `commands/mcp.command.ts`     | `tenon mcp`: `serveBridge()`, the MCP server on stdio                                   |
| `mcp/bridge.ts`               | `bridge()`: the tool list and calls, `BridgeError`, `failureMessage()`                  |
| `mcp/site-remote.ts`          | `siteRemote()` and `siteFetch()`: the MCP client of the site and its signed `fetch`     |
| `mcp/upload-media.ts`         | `upload_media`: `uploader()` and `resolveUpload()`                                      |
| `commands/upgrade.command.ts` | `tenon upgrade`: npm registry, lockfile, `<pm> add`                                     |
| `commands/users.command.ts`   | `tenon users create`, `list`, `recover`, `deactivate`, `reactivate`, `remove`           |
| `commands/media.command.ts`   | `tenon media regenerate`, `regenerateRemote()`, `regenerateReport()`                    |
