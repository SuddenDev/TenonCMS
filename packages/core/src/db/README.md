# DB

Content persistence through Kysely. `database` is always `{ dialect }`: libsql (SQLite or Turso), `node:sqlite`, Durable Object storage, Postgres (`pg`) or PGlite, each built by a helper in `src/integrations/`, or a host's own dialect. The module owns the connection, the fixed tables, their migrations and the content queries. It does not validate data or run hooks; that is [content](../content/README.md). The `cms_uploads` queries live here too; media and transfer keep the owner and expiry rule.

## Follow a read

`loadDoc()` flows through:

`queries/documents/load-document.query.ts` → `queries/document-sql.ts` → `map-document.ts`

The query file names one statement. `document-sql.ts` gives it the perspective, a `Perspective` (`"published"` or `"drafts"`) that it owns and `cms/runtime/types.ts` re-exports: `selectDocs()` picks the visible rows (`visible()`) and the `Row` columns (`rowColumns()`), with the data from `dataOf()`. `toDoc()` parses the JSON and adds `id`, `createdAt`, `updatedAt`, `publishedAt` and `hasDraft`.

A localized collection or global reads with a `Loc` (`document-sql.ts`): the requested and the default locale row join as `lr` and `ld`, `visible()` and `jsonAt()` follow the fallback, and `toDoc()` merges the rows with `mergeLocale()` and adds `locale`, `locales` and `sharedDraft`. `publishedAt` and `hasDraft` come from the requested row, or with fallback from the default row when the requested one is missing. The published perspective joins published locale rows only. Unlocalized reads pass no `Loc` and run no joins.

A joined query reads two tables with the same column names, so conditions and `ORDER BY` on `cms_documents` MUST be qualified (`cms_documents.created_at`, `cms_documents.id`). `jsonAt(db, path, perspective, loc)` reads a localized key as `COALESCE(requested, default)` with fallback, so a filter matches the value a read returns.

## Follow a find

`findDocs()` and `countDocs()` (`queries/documents/find-documents.query.ts`) share `matching()`: the visible rows, the `id`, each checked `Filter` and the read rule's `access` as `eq` filters, through `filterCondition()` (`queries/filter-sql.ts`). `valueAt()` gives the value of a key: `created_by`, `updated_by` and `created_at` are columns; a localized `updatedAt` is the later of the document and the locale row, and `publishedAt` comes from the row `toDoc()` takes it from; any other key goes through `jsonAt()`. Times are milliseconds, so `filterCondition()` parses ISO values. `ne` and `notIn` also match `NULL`; `in` and `notIn` go through `inIds()`. `hasDraft` checks the `draft` column of the row a read takes its meta from, as `toDoc()` does. `findDocs()` orders by each `Order`, then `createdAt` descending; `createdAt` adds `rowid` in the same direction, so pages never overlap. Text fields sort by `lower()`, and every key sorts `NULLS LAST`. The key `custom` of an orderable collection is the `sort_order` column, for sort and filter (`isOrderKey()`; in another collection `custom` is a field), followed by `createdAt` in the other direction: unplaced documents come first, newest first (`NULLS FIRST`), and `-custom` is the exact reverse. SQLite needs `LIMIT -1` before an `OFFSET` without `limit`. `countDocs()` replaces the columns with `COUNT(*)`.

`holdsAt(db, source, path, many, id)` asks whether a relation at a `Step[]` path in a JSON column holds `id`. Each array or blocks step adds one nested `json_each` over the items, filtered by `blockType` for a block; a `many` relation adds one more. JSON paths, block names and the id are parameters. `referencingDocs()`, `referencingGlobal()` and `referencingLocales()` (on `l.data` and `l.draft`) take a `Holds` condition on a column: `holdsAt()`, or `containsText()` for an owner whose blocks nest without limit.

## Files

| Path                           | Responsibility                                                                                                             |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                     | Entry barrel for connection, types, mapping, dialect and migration helpers.                                                |
| `types.ts`                     | `Database` (the 12 `cms_*` tables), `Db`, `InviteRow`, `UploadRow`, `JobRow`, `LocaleColumns`, `Row`.                      |
| `create-db.ts`                 | Open Kysely on the configured dialect. `isPostgres()` tells the dialects apart.                                            |
| `adapters/libsql.ts`           | Kysely driver over libsql: one client per driver, interactive transactions.                                                |
| `adapters/durable-object.ts`   | Kysely driver over Durable Object storage: transactions through `storage.transaction()`.                                   |
| `adapters/node-sqlite.ts`      | Kysely's `SqliteDialect` over `node:sqlite`: one database per driver, opened on the first query.                           |
| `adapters/pglite.ts`           | Kysely driver over PGlite: one caller at a time, transactions with `BEGIN` / `COMMIT`.                                     |
| `map-document.ts`              | Decode JSON, merge locale rows and attach document/global metadata.                                                        |
| `migrations/cms.ts`            | SQLite migrations, `migrationNames` per dialect, the Kysely migrator. Shipped ones MUST NOT change.                        |
| `migrations/postgres.ts`       | The Postgres migrations. A new migration gets a key here and in `cms.ts`.                                                  |
| `migrations/migrate.ts`        | Run CMS migrations, then better-auth migrations. On Postgres in one locked transaction.                                    |
| `migrations/fingerprint.ts`    | What the migrations produce, as text in `cms_meta`. An equal text skips `migrate()` after one read.                        |
| `migrations/sync-localized.ts` | `syncLocalized()`: moves values between shared data and locale rows when the localized keys change.                        |
| `queries/document-sql.ts`      | Shared perspective, JSON, row-column and ID expressions, and `holdsAt()` for reference scans.                              |
| `queries/filter-sql.ts`        | `Filter`, `filterCondition()` and `valueAt()`: the SQL of the keys a find filters and sorts by.                            |
| `queries/documents/`           | Find and count, load, batched ID reads, insert, update, delete and the custom order (`sort-order`).                        |
| `queries/globals/`             | Load and publish globals.                                                                                                  |
| `queries/drafts/`              | Insert, save, discard and unpublish pending document and global versions.                                                  |
| `queries/locales/`             | Upsert, discard, unpublish, delete and load the locale rows of a document or global.                                       |
| `queries/references/`          | Existing IDs, uniqueness, reverse references (also in locale rows) and populated joins.                                    |
| `queries/media/`               | Indexed media-key lookup and distinct library values.                                                                      |
| `queries/versions/`            | Record (draft saves merge), list, read and delete versions.                                                                |
| `queries/jobs/`                | The job queue: insert, claim, finish, requeue, list, delete, next due time.                                                |
| `queries/uploads/`             | Upload rows: insert, delete, lookup by id (media or one folder), filenames, rows before a time.                            |
| `queries/locks/`               | Claim and release an edit lock, one statement each.                                                                        |
| `queries/meta/`                | The content version in `cms_meta`: load and bump.                                                                          |
| `queries/invites/`             | The `cms_invites` rows; see below.                                                                                         |
| `queries/users/`               | better-auth's `user` table by name; see below.                                                                             |
| `queries/api-keys/`            | better-auth's `apikey` table: list with creator, disable, replace the secret, delete. `isApiKey()` keeps agent tokens out. |
| `queries/agent-tokens/`        | The `agent` rows of the same table: list with user, delete one, delete a user's.                                           |
| `queries/connected-agents/`    | better-auth's OAuth consents with client and user; delete an agent's or a user's tokens and consents.                      |

`cms_jobs` is the job queue. `claimJob()` takes a job with one `UPDATE … RETURNING`: SQLite serializes writers, Postgres adds `FOR UPDATE SKIP LOCKED` (`isPostgres(db)`). Times are milliseconds, `payload` and `result` are JSON text. `target`, `doc_id` and `locale` name the document of a scheduled publish. `dedupe_key` is the `key` of `queue()` (`queries/jobs/keyed-job.query.ts`); its index is not unique, because a retry MAY wait under the same key as a newer job. The unique index on `(cron, task, run_at)` lets two instances seed one cron slot once (`insertCronSlots()`). See [jobs](../jobs/README.md).

`cms_meta` holds single values of the CMS itself as `key` and `value`. The row `contentVersion` is the content version: the time and four random characters, so a restored or new database never repeats a value. No row reads as `"0"`. An archive leaves the table out, and an import writes a new version. See [content](../content/README.md). The row `migrations` is the fingerprint of the last successful `migrate()`; see below.

`cms_documents` holds one JSON row per document; `cms_globals` holds one per global. Both have pending `draft` data and `published_at` (`NULL` before first publication and after an unpublish). Published reads see published rows and `data`. Draft reads see every row and `COALESCE(draft, data)`.

`existingIds()` counts published and unpublished rows. Uniqueness and deletion reference scans use published `data`. `cms_uploads` reserves unfinished upload keys and binds uploads to their users; media and staged imports query it through `queries/uploads/`.

`cms_media_key_idx` is a partial unique index on `json_extract(data, '$.key')` for `collection = 'media'`. Its lookup repeats that expression and filter as literal SQL so SQLite uses the index. Values remain parameters. Field names MUST be checked against the schema before they reach content filter queries.

## Start

The first `db()` call runs `migrate()`, then `syncLocalized()`. On an up-to-date database each is one read, and neither writes.

`migrate()` compares the fingerprint of this version and config (`migrationFingerprint()`) with the row `migrations` in `cms_meta`:

- It holds the CMS migration keys of the dialect, the version of better-auth, and the tables, columns and indexes better-auth expects for the resolved options, plugins and extra fields included.
- No row, or any difference, runs the full check. That covers a new database, one from a version without fingerprints, and one that a newer version migrated. There is one row, so two versions on one database each run the full check after the other.
- The row is written after both migration sets, in their transaction where the dialect has one. A failed run stores nothing. Durable Objects and `node:sqlite` have no such transaction, so there it is the last statement.
- The read runs outside a transaction, because it fails on a new database and a failed statement ends a Postgres transaction.
- It is not in `cms_schema_state`: 0.32 exports that table and reads its rows as localized keys.

A matching fingerprint means that nobody looks at the tables. So a start does not repair a table, column or index of better-auth that someone removed by hand, and better-auth's warnings about column types appear only when the full check runs. The full check never repairs a `cms_*` table, because Kysely goes by its list of executed migrations. To force the full check on the next start:

```sql
DELETE FROM cms_meta WHERE key = 'migrations';
```

## Locale tables

Migration `005_cms_locales` adds three tables:

| Table                  | Columns                                                                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `cms_document_locales` | `document_id`, `locale`, `data`, `draft`, `created_at`, `updated_at`, `published_at`. Primary key `(document_id, locale)`.    |
| `cms_global_locales`   | The same with `name` instead of `document_id`. Primary key `(name, locale)`.                                                  |
| `cms_schema_state`     | `kind`, `name`, `localized`: the localized top-level keys last synced, as a JSON array or `NULL`. Primary key `(kind, name)`. |

A localized collection or global keeps shared fields in `cms_documents` / `cms_globals` and localized fields in the locale row's `data` and `draft`. A locale row is published when its `published_at` is set; the document row's `published_at` tracks the shared fields. Unlocalized entries have no locale rows. A document delete removes its locale rows in the same transaction. A locale removed from the config keeps its rows, and reads ignore them.

`syncLocalized()` runs once per connection, after the migrations (`cms/runtime/create-runtime.ts`). It compares the localized keys per entry and the default locale with `cms_schema_state`. Without a change that is one read, so a second start writes nothing and opens no transaction. With one, a transaction reads the state again, writes the rows that differ and moves the changed keys for `data` and `draft`: shared to the default locale's row (a missing row is created with the document's `published_at`), or back to the shared data. Other locales keep their rows. The first run with an empty state only records. The row `kind = 'meta'`, `name = 'defaultLocale'` stores the default locale; a change moves nothing and logs a warning with the number of documents that have no row in the new one. Moves are logged with consola, for example `moved posts.title to locale rows (12 documents)`.

The same transaction first moves the rows of a renamed built-in global and the permissions that API keys have for it: `core.localized.renamed` maps the old id to the new one. A migration cannot do this, because a site MAY have its own global with the old name, and only the config knows. The rename runs once, at the first start that records the new id.

## Postgres

`isPostgres(db)` (`create-db.ts`) is true when the Kysely adapter is `PostgresAdapter`: `postgres()` and `pglite()` from `tenoncms/postgres` and `tenoncms/pglite`. It holds for a transaction too. better-auth gets `type: "postgres"` from it.

- JSON stays `text`. A path read casts: `(data)::jsonb #>> '{a,b}'` returns text, so `filterCondition()` compares text and parameters arrive as text (`5`, `true`).
- `valueAt()` casts a `number` field to `double precision` when its text is a number, so it compares and sorts by value. Other text reads as `NULL` instead of failing the query. On SQLite, `json_extract()` already returns numbers.
- The helpers that differ take `db` first: `jsonAt()`, `valueAt()`, `filterCondition()`, `holdsAt()` (`jsonb_array_elements`), `inIds()` (`= ANY(array)`), `eachItem()`, `containsText()` (`strpos`), `jsonArrayOf()` (`json_agg`), and `mediaKeyQuery()`, whose literal MUST match the Postgres index `(data::jsonb ->> 'key')`.
- A scalar where an array is expected yields no items (`arrayOrNull()`), as in SQLite it yields no match.
- Times are milliseconds in `bigint`. Both drivers parse `bigint` as a number; `pg` would return a string.
- `cms_documents` and `cms_versions` have a `rowid` identity column, so `ORDER BY … rowid` works in both.
- better-auth's columns are camelCase. Raw SQL MUST quote them (`k."createdAt"`), or Postgres folds them to lowercase. Its booleans are `boolean`: compare with `true` / `false`, and read them as a number or a boolean.
- `migrate()` runs both migration sets in one transaction that holds `pg_advisory_xact_lock`. A transaction lock, not a session lock: behind PgBouncer in transaction mode (Neon's pooled URL), a session lock can stay on another server connection. `syncLocalized()` takes the same lock when it moves values (`lockStart()`), because a second move of the same keys would drop them from the drafts. `migrate.live.test.ts` checks both with four instances on one fresh database; it needs `POSTGRES_TEST_URL`.
- better-auth 1.7 creates an array field (`string[]`, as the OAuth tables have) as `text` on SQLite and then warns on every full check that the column is not JSON. `migrate()` drops that one warning and passes every other message to the configured logger.
- On libSQL, `migrate()` runs in a `write` transaction, which takes the database's write lock at `BEGIN`. Without a matching fingerprint, `migrate()` first checks, read-only, whether anything is pending, so an instance on a migrated database writes only the fingerprint. The other instances wait for it and then find the work done. `migrate.test.ts` checks four instances on one fresh file, and on a migrated file without a fingerprint.
- A libSQL file MAY have writers in several processes, such as two servers, or a server and the `tenon` CLI. The driver in `adapters/libsql.ts` waits up to five seconds (the client's option `timeout`) for their lock: `BEGIN` retries without blocking the thread, a commit waits with SQLite's busy timeout. It also reconnects after a busy answer, because `@libsql/client` 0.18 leaves the failed statement open and then fails every later commit. A transaction MUST NOT wait for slow work, or the other processes time out.
- PGlite has one connection. Like `:memory:` libsql, a query outside `trx` during a transaction waits forever.

## Invite and user queries

Migration `006_cms_invites` adds `cms_invites`: `id`, `email` (lowercase, unique), `role`, `token_hash` (SHA-256 hex, unique), `invited_by`, `expires_at`, `created_at`. `queries/invites/` inserts, finds by token or email, lists, renews (`RETURNING`), claims (`DELETE … RETURNING`, so a token claims once) and deletes. Queries that check expiry take `now`.

`queries/users/` reads better-auth's `user` table by name with plain SQL: `userExists()` by email, and `otherAdmins()`, the active admins other than one user, for the last-admin guard.
