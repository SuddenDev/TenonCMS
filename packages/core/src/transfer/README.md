# transfer

Export and import of all content as one ZIP archive: `cms.export()`, `cms.import()`, `cms.exportSummary()` and their routes under `/_tenon/export` and `/_tenon/import`. A `full` archive also holds users, accounts, API keys and jobs; the `tenon backup` CLI writes one. Used for backups, for moving content between databases, and as the data of a [seed](../lifecycle/README.md). `cms.prune()` deletes the stored content that an export still holds but the schema no longer has. The guide is [Backup and restore](../../../../docs/content/docs/1.core/7.operations/4.backup-and-restore.md).

## Follow an export

`cms.export()` flows through:

`local/transfer.local.ts` → `operations/export.operation.ts` → `client-zip`

The rows of the five content tables in `format.ts` (`TABLES`) are read in one transaction, as stored: JSON text, epoch times, `NULL` drafts. Every row is written, also the rows of collections and globals that the schema no longer has, because a backup is complete. Postgres' `rowid` is left out. `manifest.json` records the localized keys from `cms_schema_state`, because the rows are split for those keys. With media, the original of each media document streams from storage into `media/<key>` while the ZIP is read. Variants are left out.

## Full archives

`scope: "full"` adds the tables of `fullTables()` under `tables/<table>.ndjson`: Tenon's `cms_*` tables and better-auth's tables (`getAuthTables()`, plugin tables included), the user table first. Left out: sessions, verification tokens, rate limits, device codes, every OAuth table (signing keys, clients, tokens and consents), uploads in progress, locks, the schema state, `cms_meta` and the migrations. The signing keys are encrypted with the site's secret, and the clients and consents belong to tokens that stay behind. Tables of the host are never included. The manifest records the dialect, the migrations and the columns of each extra table.

A full import empties the tables bound to a user (`userBoundTables()`: sessions, device codes and the OAuth tokens and consents) and the extra tables, inserts the extra rows, then runs the `replace` import of the content. So everyone is signed out, every connected agent is disconnected, and `created_by` keeps the restored users.

The rows are written as the driver returns them. Every supported driver accepts the other dialect's values: SQLite's `0` and `1` for a Postgres `boolean` and the reverse, and ISO dates for both. JSON is the exception. Postgres returns better-auth's `json`, `string[]` and `number[]` columns (`jsonColumns()`) parsed, so the import of a Postgres archive writes them as JSON text, which both dialects take. SQLite cannot bind an object, and `pg` would send an array as a Postgres array. So a full archive moves between SQLite and Postgres, like a content archive. Columns that better-auth does not describe move as they are. `operations/import.live.test.ts` checks the moves against a real Postgres server; it needs `POSTGRES_TEST_URL`.

Since format version 2, every manifest also holds `targets` and `counts`. Version 1 archives still import.

## Follow an import

`cms.import(blob, { mode })` flows through:

`local/transfer.local.ts` → `operations/import.operation.ts` → `read-zip.ts`

1. `readZip()` reads the central directory through ranged reads of a `Blob` or a `ZipSource`, so a file-backed `Blob` (`fs.openAsBlob()`) or a file in storage is never fully in memory. STORE and DEFLATE (`DecompressionStream`) only, no ZIP64. A broken ZIP throws `ZipError`, whose message reaches the caller. Any other read error, e.g. of storage, is logged and answers a generic message.
   Then `readManifest()` and `readNdjson()` (`read-archive.ts`) check the manifest and every row with zod. A wrong shape, a line that is not JSON, a row without the columns the import reads or a media row whose `data` has no string `key` is a `ValidationError` on `archive` that names the entry and line, never the row's values. `POST /import/check` uses the same `manifestSchema`.
   `renameManifest()` and `renameRows()` (`operations/rename-targets.ts`) then give built-in globals of an older archive their current names, from `core.localized.renamed`. `POST /import/check` renames the manifest too. A target is renamed only when the manifest lists it as not localized and lacks the new id, so the localized global of the interface texts, also named `translations`, keeps its rows.
2. `checkArchive()` checks the manifest and the targets of the rows: every collection and global MUST exist in the schema. `unknownTargets()` finds the ones that do not, and the check returns them as `unknown`. They are an error, unless `skipUnknown` is set: then `withoutTargets()` drops their documents, globals, locale rows and versions before the check of the media keys and before any write, and the import logs their names. The default stays an error, because an import into the wrong config would drop content. `merge` and `missing` MUST have the same localized keys as the config for the targets that are written, because only `replace` can move values. A `full` archive MUST use `replace`, have exactly the CMS migrations this version ships for its dialect (`migrationNames` in `db/migrations/cms.ts`) and tables with its columns. The names differ between SQLite and Postgres, and the database here ran its own at startup. Every media key MUST follow the rules of `media/library/names.ts`, so an archive never writes into `.variants`, `.tmp` or a dot folder. In `merge` and `missing`, a media key MUST NOT belong to another media document here. `dryRun` returns this check and stops. `POST /import/check` runs it on a manifest alone, so a dry run never uploads the archive.
3. Media files stream into storage before the transaction, through `writeFile()` (`media/storage/write-file.ts`). `missing` skips the files of documents that exist. A file stored with the same size is skipped, so a failed import can run again. Storage does not roll back: a rollback leaves new keys as unused files, and a document that the archive overwrites keeps the archive's bytes under its old row.
4. One `transaction()`:
   - `replace` deletes the content tables, `cms_locks` and queued jobs with a target.
   - `missing` drops rows of documents and globals that exist, with their locale rows and versions.
   - `merge` deletes the locale rows of the documents and globals it overwrites.
   - Then the rows are inserted with `ON CONFLICT` (`DO UPDATE` for `merge`, `DO NOTHING` otherwise), as many per insert as fit into 100 bound parameters. Id lists go in as one parameter (`inIds()`).
   - `created_by` / `updated_by` become `NULL` unless the id is a user or `key:<id>` of an API key here.
   - `replace` writes the archive's localized keys to `cms_schema_state`, for the targets the schema has, and runs `syncLocalizedIn()`, which moves values to the config's keys.
   - Every mode gives the content a new version (`bumpContentVersion()`), so cached pages are rendered again.
5. After the commit: `cms.media.regenerate()` when the image provider prerenders, then `afterImport`.

No hooks, validation or webhooks run. The rows of the archive are held in memory.

## Follow a prune

`cms.prune({ dryRun })` flows through:

`local/transfer.local.ts` → `operations/prune.operation.ts`

`unknownRows()` groups `cms_documents` by collection, `cms_globals` by name and `cms_versions` by target, and keeps the targets that `unknownTargets()` returns: the same rule as the import, so what an import would skip is what a prune deletes. `dryRun` returns these counts. Otherwise one `transaction()` deletes, per target, the documents or the global, their locale rows, versions, locks and queued jobs, then the `cms_schema_state` rows of every target the schema does not have, and gives the content a new version when it deleted something. No hooks run, and the files of a removed media library stay in storage.

`syncLocalizedIn()` never deletes a state row on its own. A target that leaves the schema and comes back, as on a switch between branches, still has its rows. Without the recorded keys, the next sync would treat every localized key as new and split rows that are split already, which drops the pending draft values of those keys.

## Staged import and export

Hosts limit request and response bodies (Vercel: 4.5 MB). With media, the admin moves archives through media storage instead:

- **Import** (`operations/import-upload.operation.ts`): the steps of a media upload. `POST /import/uploads` reserves a row in `cms_uploads` under the dot folder `IMPORTS` (`.tenon/imports`) and returns part URLs, presigned for S3. `findImportUpload()` loads the row with the owner and expiry rule of media uploads (`ownUnexpiredUpload()`). The parts go up like a media file. `POST /import/uploads/:id/complete?mode=` assembles the archive, imports it from storage with range reads, then deletes the file and the row, also after a failure. Invalid `parts` answer 400 before that, so the upload stays. Media folders never start with a dot, so `findUpload()` of the media routes skips these rows, and no media document points to the file. `removeExpired()` deletes an archive that a crash or an abandoned upload left behind, on the next upload and on the job clock tick after it expires.
- **Export** (`operations/stage-export.operation.ts`): `POST /export` answers `{ url }`. With `storage.downloadUrl` (S3), the archive is written to `.tenon/exports/<time>-<uuid>.zip` and the URL is presigned for 12 hours; exports older than that are deleted on the next export. Without it, the URL is `GET /export`, which streams.
- `client.import()` takes the staged path and falls back to the body when `/import/uploads` is missing (`media: false`). `client.exportLink()` returns the URL.

With a public bucket (`publicUrl`), a staged archive is readable by anyone who knows its random key until it is deleted.

## Access

`requireBackup(scope, op)` in `access.ts` lets through server code (`overrideAccess`), admins and API keys with `op` on `backup`: `read` to export and to prune with `dryRun`, `update` to import and to prune. Local API and staged operations call it; the endpoint calls it too for export and import, and adds `no-store`. `POST /prune` leaves the check to `cms.prune()`, because the operation depends on its body. `apiKeyReach()` lets a key with any `backup` grant reach these routes. The import body MUST be `application/zip`, the staged routes take JSON or raw parts: Hono's `csrf()` checks only form types, and browsers preflight these bodies cross-site.

## Files

| File                                    | Role                                                           |
| --------------------------------------- | -------------------------------------------------------------- |
| `format.ts`                             | Manifest, entry names, tables and columns, modes, staging keys |
| `access.ts`                             | `requireBackup()`                                              |
| `operations/full-tables.ts`             | `fullTables()`, `userBoundTables()`, `jsonColumns()` of `full` |
| `operations/count-archive.ts`           | `countArchive()`, `databaseState()`                            |
| `operations/check-archive.ts`           | `checkArchive()`, `archiveTargets()`, `unknownTargets()`       |
| `operations/rename-targets.ts`          | `renameManifest()`, `renameRows()`                             |
| `read-zip.ts`                           | ZIP reader over a `Blob` or `ZipSource`                        |
| `read-archive.ts`                       | Server-only zod schemas of the manifest and rows, and readers  |
| `operations/export.operation.ts`        | `exportContent()`                                              |
| `operations/import.operation.ts`        | `importContent()`                                              |
| `operations/prune.operation.ts`         | `pruneContent()`                                               |
| `operations/import-upload.operation.ts` | The staged import steps                                        |
| `operations/stage-export.operation.ts`  | `stageExport()`: the download link                             |
| `local/transfer.local.ts`               | `cms.export()` / `cms.import()` / `cms.prune()`                |
| `endpoints/transfer.endpoint.ts`        | `/export`, `/import`, `/import/uploads`, `/prune`              |
