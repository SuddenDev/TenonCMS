# Content

The engine that collections, globals and media share. It runs the lifecycle, validation, hooks, population and integrity checks for every read and write. It gets a CMS core and a call scope and exposes no public API of its own. Feature modules such as [collections](../collections/README.md) and [globals](../globals/README.md) call into it. It calls back up in a few places: `writes/remove-document.ts` runs the collection `update` and global `setGlobal` operations, writes check `requireUnscheduled()` from [schedule](../schedule/README.md), and `lifecycle/collect-hooks.ts` appends the hooks of [webhooks](../webhooks/README.md).

## Follow a create

`cms.create("posts", data)` enters through `collections/operations/create.operation.ts`, then flows through:

`lifecycle/run-operation.ts` → `writes/write-document.ts` → `writes/prepare-data.ts` → `writes/persist-document.ts`

`runOperation()` runs operation hooks and delegates transaction ownership to `cms/runtime/transaction.ts`. `writeDocument()` owns the save, draft, publish or deletion-effect mode and selects its source. `prepareData()` merges the input over it and validates it, and `persistDocument()` checks integrity, saves and runs the after hooks:

```text
transaction -> beforeOperation -> defaults -> slugs -> beforeValidate -> parse
-> validate -> beforeChange -> parse again -> unique -> references -> save
-> afterChange -> afterRead -> afterOperation -> commit
```

Draft saves check types and run the before hooks, then save the pending version. They skip custom validation, uniqueness, reference checks and `afterChange`. Publishing runs the full pipeline over the pending data.

## Content version

The content version is a string that changes with every change of published content. A cache of rendered pages puts it into its key (`src/page-cache/`), and `GET /content-version` (`endpoints/version.endpoint.ts`) answers it without a caller lookup. With the `cache` option, it is also the weak `ETag` of a published read that every visitor gets, together with the current `maxAge` window (`../http/middleware/read-cache.middleware.ts`). `bumpContentVersion()` (`db/queries/meta/`) writes a new value in the transaction of the change, so a rollback keeps the old one.

`runChangeHooks()` (`lifecycle/run-change-hooks.ts`) runs the `afterChange` or `afterDelete` hooks and then bumps. Every stage that changes what published reads return ends there: `persist-document.ts`, `unpublish-document.ts`, `remove-locale.ts` and `remove-document.ts`, for media too. Writes without these hooks bump themselves: a reorder, a structure switch of an entry without drafts, an import and a prune that deletes. Draft saves and discards do not bump, except a draft that moves a document in the custom order. A new write path that changes published data MUST do one of the two, or cached pages stay stale until they expire.

`writeDocument()` builds one internal `WriteState` for preparation and persistence. Callers provide the target, operation, input, optional ID and mode. They do not supply derived fields, hook arguments, loose parsing or locale-row existence. `prepare-data.ts` keeps validation looseness separate from storage mode; `persist-localized.ts` owns shared drafts and empty translations.

## Follow a read

`cms.find("posts", { populate: { author: true } })` flows through:

`reads/read-documents.ts` → `reads/read-results.ts` → `population/populate.ts` → `population/select-fields.ts`

`read()` first checks `where`, `sort`, `limit` and `offset` with `validateQuery()` (`reads/validate-query.ts`). It turns `where` into `Filter`s: a plain value is `eq`, an object lists operators, and each key takes the operators and values of its field type (`kindOf()`). `createdBy`, `updatedBy`, the times and `hasDraft` are meta keys with their own operators. An unknown key or operator, or a value of the wrong type, throws `ValidationError`. An `orderable` collection also sorts by `custom`, its custom order, and without `sort` it sorts by it. Its `where` takes `custom: null` and `{ ne: null }`: whether a reorder has placed the document. `countDocuments()` checks `where` the same way and counts with `countDocs()`. `countNestedDocuments()` counts per parent id. All take the read rule, perspective and locale from `requireQueryBounds()`, so a count matches its find.

[access/read.ts](../access/read.ts) owns admission and field-query eligibility before loading. `readDocs()` runs `beforeRead`, population, field and collection `afterRead`, media URLs, `alternates` (`reads/alternates.ts`: one published query for all locales, then the read hooks and `permalinkUrl()` per locale), `permalink` (`reads/permalinks.ts`: `permalinkUrl()` in the read's locale), then the `select` of relation fields, then the read's `select`. Population replaces relation ids with documents. It loads all targets of one field in one query, and each loaded batch runs its own collection's read hooks in the scope of the outer read. Outside a transaction, the fields and block types of a level load at the same time, so hooks of different fields can overlap. Only Postgres runs the queries in parallel, with up to one connection per field: Kysely runs one query at a time on every SQLite dialect, Turso included, and PGlite has one connection. Groups, arrays and blocks pass the plan through and count no hop; the items of every document populate together, an array's with its `fields`, a blocks field's once per block name with that block's sub-plan. Rich text becomes HTML last (`renderRichtextFields()` in [richtext](../richtext/README.md#follow-a-read)), so hooks see its JSON and a field that `select` leaves out costs nothing.

## Files

| Path                                                  | Responsibility                                                                                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `targets.ts`                                          | Collection and global names, `targetKey()` and its inverse `targetOfKey()`, schema lookup, name checks and draft eligibility.              |
| `locale.ts`                                           | `withLocale()`: applies `locale` and `fallback` to a scope and rejects unknown locales.                                                    |
| `lifecycle/run-operation.ts`                          | Operation hooks, delegation to the transaction owner and `afterError` after rollback.                                                      |
| `lifecycle/collect-hooks.ts`                          | Hook order: collection or global, then plugins, then root, then the webhook hook. None for media.                                          |
| `lifecycle/run-change-hooks.ts`                       | `runChangeHooks()`: the `afterChange` or `afterDelete` hooks, then a new content version.                                                  |
| `endpoints/version.endpoint.ts`                       | `GET /content-version`: the content version.                                                                                               |
| `lifecycle/hook-args.ts`                              | The arguments every hook gets.                                                                                                             |
| `lifecycle/run-read-hooks.ts`                         | `beforeRead` and `afterRead`, shared by reads, writes and population.                                                                      |
| `reads/validate-query.ts`                             | `validateQuery()`: checks `where`, `sort`, `limit` and `offset` against the fields and returns the `Filter`s and `Order`s of the query.    |
| `reads/drop-unknown-keys.ts`                          | `dropUnknownKeys()`: removes stored keys that are no field before `beforeRead`, inside groups and items too.                               |
| `reads/`                                              | Load documents and globals, check read options and run read processing.                                                                    |
| `reads/loc-of.ts`                                     | `locOf()`: the locale descriptor (`Loc`) of a read, with structure fields and their default sync state, or `undefined` when not localized. |
| `reads/merge-locale.ts`                               | `mergeLocale()`: shared fields plus the locale row, then the default row, then `null`; lists from the shared structure when synced.        |
| `reads/alternates.ts`                                 | `addAlternates()`: the `alternates` metadata, one published query for all locales.                                                         |
| `reads/permalinks.ts`                                 | `addPermalinks()`: the `permalink` metadata, the public URL in the read's locale, `null` without one.                                      |
| `collections/operations/local/alternates-at.local.ts` | `alternatesAt(url)`: matches a URL against the `permalink` templates (top-level fields only), reads that document with `alternates`.       |
| `writes/`                                             | The write pipeline, publish, unpublish, discard and delete. `prepare-data.ts` prepares; `persist-document.ts` saves.                       |
| `writes/split-locale.ts`                              | `splitLocale()`: written data to shared and localized keys; a synced list to its structure and values by item id.                          |
| `writes/persist-localized.ts`                         | `persistLocalized()`: saves a localized write to the document row and the locale row.                                                      |
| `writes/unpublish-document.ts`                        | `unpublish()`: sets `published_at` to `NULL` and keeps `data`; the draft stays or becomes a copy of `data`. One locale, or the entry.      |
| `writes/discard-locale.ts`                            | `discardLocalized()`: drops one locale's draft, or every draft with `all`.                                                                 |
| `writes/copy-locale.ts`                               | `copyLocalized()`: fills a locale from another through the write pipeline.                                                                 |
| `writes/remove-locale.ts`                             | `removeLocalized()`: deletes one locale row and runs `afterChange`.                                                                        |
| `writes/sync-structure.ts`                            | `setSyncStructure()` and `applySyncStructure()`: switch a document, or every document of a collection, to one shared item structure.       |
| `population/populate-plan.ts`                         | What a populate option resolves at each key and hop. Groups and lists are always on.                                                       |
| `population/populate.ts`                              | Batched relation and join reads, with the target's read hooks.                                                                             |
| `population/default-select.ts`                        | The `select` of relation fields: trims populated documents where the read's `select` has no object for them.                               |
| `population/select-fields.ts`                         | Projection to the `select` keys. Items keep `id` and `blockType`; blocks by block name.                                                    |
| `population/validate-select.ts`                       | Checks that `select` fits the fields and what `populate` resolves.                                                                         |
| `integrity/check-*.ts`                                | Existing ids, file rules and unique values before a save, at positional paths.                                                             |
| `integrity/nested-stages.ts`                          | `stagesOf()` and `isThere()`: the locales a nested document has a version in and is live in.                                               |
| `integrity/require-parent.ts`                         | `requireParent()`: the parent of a nested document is as far as the document, and there is no loop.                                        |
| `integrity/require-no-nested.ts`                      | `requireNoNested()` for a delete, `requireNoNestedAt()` for an unpublish or a locale that goes.                                            |
| `integrity/find-references.ts`                        | Every document and global that points to a document.                                                                                       |
| `integrity/apply-on-delete.ts`                        | `restrict`, then `set-null`, then `cascade` after a delete.                                                                                |

`checkRefs()` walks the data with `eachField()`, so it reaches references at any depth and fails at the positional path (`links.1.page`). `references()` runs one query per `Step[]` path (`schema/traversal/relation-paths.ts`). An owner with a block inside itself (`nestsItself()`) has no complete list of paths: one text search finds its rows that contain the id, and a walk over each row gives positional paths. `clear()` in `apply-on-delete.ts` reaches every item that holds the value through `holdersAt()`, and `set-null` clears it in each item and keeps the items.

`writes/remove-document.ts` deletes the row first and applies `onDelete` effects in the same transaction. Effects use the original scope, so a cascade that comes back to a deleted row finds nothing and cycles end. Hooks MUST make nested calls through the `cms` they get, so the calls join the transaction.

`writes/persist-document.ts` records a version after each save (`db/queries/versions/record-version.query.ts`). Draft saves of one user merge into one version until a 30-minute break. `writes/remove-document.ts` deletes the versions with the document. See [versions](../versions/README.md).

`writes/write-document.ts` compares the caller's `updatedAt` with the loaded source, after access and before any hook. A mismatch throws `ConflictError`. Publish passes the token through `writes/publish-document.ts`.

### Documents of a nested collection

In each locale, a live document needs a live parent and a draft needs a parent with a version. Two checks keep that, one from each side. `stagesOf()` (`integrity/nested-stages.ts`) gives both the locales a document has at each stage, and `isThere()` lets the default locale stand in with `localization.fallback`.

- **The parent of a write:** `requireParent()` (`integrity/require-parent.ts`) runs in `writes/prepare-data.ts` before the `beforeChange` hooks, and again when they set another parent. It checks only a write that brings the document into the locale, puts it live or moves it, so older content stays editable. It also rejects loops, and a place where the document or one inside it would be deeper than `nested.maxDepth`: `requirePlace()` counts the levels above and below as the lists show them, in the drafts and, for a save or publish, in the published content. With a parent field that all locales share, a move is checked in every locale the document has. It throws a `ValidationError`.
- **The nested documents of a write:** `requireNoNestedAt()` (`integrity/require-no-nested.ts`) runs before an unpublish, the removal of a locale and the discard of a locale that is only a draft. A live document counts for its live parent and for the one its draft names. `requireNoNested()` runs in `writes/remove-document.ts` for every delete, and for the discard of a never-published document. It reads with drafts, because `onDelete` finds a drafted parent only in locale rows. Both throw a `ConflictError` with the code `NESTED`.

The first version of a locale takes the parent of the default locale when the write names none (`withInheritedParent()` in `writes/write-document.ts`).

In an `orderable` one, `writeDocument()` compares the level before and after a save or draft, as the admin lists it (`levelsOf()`: with drafts and fallback). Another level puts the document last in the custom order (`placeMovedLast()`, with `lastSortOrder()`). Nothing is placed before the first reorder. The place is one for every locale and perspective, so a drafted move changes the live order and bumps the content version.

## Locales

`withLocale()` (`locale.ts`) puts `locale` and `fallback` on the scope. An option wins over the scope's value, which a nested call inherits, and the defaults are `localization.defaultLocale` and `localization.fallback`. An unknown locale, or any locale without `localization`, throws a `ValidationError`. Hooks get `locale` from the scope. Unlocalized collections and globals ignore it.

`locOf()` turns `fallback` off for the global of the translations, which fills each text in an `afterRead` hook instead ([translations](../translations/README.md)).

The default sync state in a `Loc` comes from the `tenon:structure` global, which each call loads once (`reads/loc-of.ts`). A write path that can change that global MUST call `structureSettingsChanged()`, as `runChangeHooks()` and the import do.

A localized read passes the `Loc` of `locOf()` to the queries, which join the requested and the default locale row. `mergeLocale()` builds the document: shared keys from the document row, each localized key from the requested row, then the default row when `fallback` is on, then `null`. A stored `null` falls back too. Population reads each target with its own `Loc` in the same locale. `addAlternates()` runs after the read hooks, only for collections with a `permalink`, and reads the published perspective without fallback in every locale.

A localized write loads the merged document of the scope's locale (shared fields plus that locale's row, no fallback, `db/queries/locales/load-locale-doc.query.ts`) and runs the whole pipeline on it. `writes/persist-localized.ts` then splits the data with `splitLocale()`: shared keys go to the document row, localized keys to the locale row. A draft save writes both `draft` columns, but leaves the shared draft alone when the shared values do not change. A publish writes both `data` columns and clears both drafts. A published write never creates a row for a locale without values.

A localized entry with lists MAY share one item structure across locales (`syncStructure`). The shared row then holds the structure of each list and each locale row its values by item id; `mergeLocale()` and `splitLocale()` convert both ways, and `writes/sync-structure.ts` switches a document. See [Localization](../../../../docs/content/docs/1.core/3.working-with-content/6.localization.md).

`writes/unpublish-document.ts` takes the scope's locale offline (its row keeps `data`, and a missing `draft` becomes a copy of it). The shared row goes with the last published locale, which `loadLocaleDoc()` lists in `locales`. It reuses `loadSource()` of `write-document.ts` and runs `afterChange` like `remove-locale.ts`, with the published document as `previousDoc`. A document that is not published is returned as it is.

`writes/discard-locale.ts` drops one locale's draft and keeps the shared draft; with `all`, every draft goes. Locale rows that were never published are deleted, and so is a never-published document without rows. `copy-locale.ts` reads the source locale in the drafts perspective without fallback and writes it to the scope's locale (a draft, or straight to the data with `drafts: false`). `remove-locale.ts` refuses the default locale and the last row.

Integrity covers locale rows. `checkUnique()` compares a localized key with the values a read of that locale returns, fallback included. `references()` also scans the data and the draft of every locale row for localized relation, image and file keys. `onDelete()` writes `set-null` back to the row that holds the ID, in its locale, and a pending locale draft is rewritten without hooks. Deleting a document deletes its locale rows in the same transaction.
