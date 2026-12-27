# Collections

This module defines collections and handles document operations. Local API methods bind operations to a CMS scope; HTTP endpoints expose those methods. Shared validation, hooks and persistence live in [content](../content/README.md).

## Follow a create

`POST /_tenon/collections/posts` flows through:

`endpoints/create.endpoint.ts` → `operations/local/create.local.ts` → `operations/create.operation.ts` → `content/writes/write-document.ts`

The local method checks that the collection exists, is writable, and supports drafts when requested. The operation enters the shared content lifecycle; the writer handles validation, hooks and persistence. A server call to `cms.create()` starts at the local method.

## Files

| Path                | Responsibility                                                                                                                                        |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/`           | Collection options and `defineCollection()`, which preserves field and hook types.                                                                    |
| `operations/local/` | Bind API methods to a scope and check collection-specific rules.                                                                                      |
| `operations/`       | Run reads, writes, publish, unpublish, discard, delete, duplicate, copy-locale, remove-locale, sync-structure and reorder through the content engine. |
| `endpoints/`        | Parse HTTP requests and call the scoped local API. `routes.ts` groups public reads and writes.                                                        |

`find.operation.ts` keeps list, newest-match and ID reads together because they share the read pipeline but pass different hook arguments. `count.operation.ts` runs `count` as its own operation, `"count"`: only `beforeOperation` and `afterOperation`, around `countDocuments()`. `GET /collections/:name/count` (`count.endpoint.ts`) MUST mount before `/:id` in `routes.ts`.

`POST /collections/:name/bulk` (`bulk.endpoint.ts`) checks `{ action, ids, locale?, allowBrokenLinks? }` with zod (at most `MAX_BULK_IDS`, 100) and calls the scoped `publish`, `unpublish` or `delete` once per distinct id, one after another. Each call is its own operation, so a failure rolls back only that document. A failure becomes `{ id, status, ...body }` through `errorReply()`, the mapping the error handler uses, and the route answers 200 with `{ done, failed }`. There is no bulk method in the local API: server code loops itself. In a nested collection, it publishes parents before, and unpublishes and deletes them after, the documents inside them, so a selection does not block itself.

`config/nested.ts` checks the `nested` option (see [Follow a nested count](#follow-a-nested-count)). `config/columns.ts` checks a collection's table `columns` and its `thumbnailField`, which MUST name a top-level image field, when the CMS is defined (`checkColumns()` and `checkThumbnailField()`, from `checkSchema()`), and resolves the default columns (`tableColumns()`). `/schema` sends every collection with its resolved `view` (its own, else `admin.view`, else `"pane"`) and `columns`, so the admin needs no fallback. Drafts are enabled by default; set `drafts: false` on a collection to disable them. `schedule: true` lets editors schedule a publish or unpublish; it needs drafts, and [schedule](../schedule/README.md) owns the operation, local method and route.

## Follow a nested count

`GET /_tenon/collections/pages/nested-counts?id=a&id=b` flows through:

`endpoints/count-nested.endpoint.ts` → `operations/local/count-nested.local.ts` → `operations/count-nested.operation.ts` → `content/reads/read-documents.ts` (`countNestedDocuments()`) → `db/queries/documents/find-documents.query.ts` (`countDocsBy()`)

A collection with `nested` names its parent field: a top-level, single, optional `relation` to itself with `onDelete: "restrict"`. `config/nested.ts` (`checkNested()`, from `checkSchema()`) throws at startup for any other field, and for a `maxDepth` that is not a whole number of 2 or more. The endpoint answers 400 for a collection without `nested`, and for no id or more than `MAX_NESTED_IDS` (100). The local method rejects such a collection with a `ValidationError`. The operation runs as `"countNested"`, a read without a transaction: `beforeOperation` gets `{ collection, ids, options }`, `afterOperation` the counts by id. `countNestedDocuments()` adds `parent in ids` to the `where` and runs it under the read rule, perspective and locale of `find()`; `countDocsBy()` groups the matching rows by the parent value a read returns, with locale fallback (`GROUP BY 1`, so Postgres compares no two copies of the parameters). Ids without nested documents count `0`. The admin counts the rows of its pane list with it; a level itself is a plain `find()` filter (`parent: id`, or `parent: null` on the top level).

## Follow a reorder

`POST /_tenon/collections/faq/:id/reorder` flows through:

`endpoints/reorder.endpoint.ts` → `operations/local/reorder.local.ts` → `operations/reorder.operation.ts` → `db/queries/documents/sort-order.query.ts`

The custom order of an `orderable` collection is the `sort_order` column of `cms_documents`, a number outside the data. It is shared by every locale and is no part of drafts or versions. A new document has none, and reads sort it before the placed ones, newest first (`findDocs()` in [db](../db/README.md)). `where: { custom: null }` finds such documents. The local method checks the collection and the placement: exactly one of `before` and `after`, a document id. The operation runs as an `update` in one transaction: it checks the `update` rule of the document, rejects a placement next to itself or an unknown neighbour, gives unplaced documents their places in the order reads show them (`placeUnordered()`), and takes the middle between the neighbour and the nearest place beyond it, or one step past an end. When no number lies strictly between them, after about fifty moves into the same gap or for two equal places, `renumberSortOrder()` numbers the collection 1, 2, 3 and so on, and the middle is taken again. With `sort`, the operation first checks that the `update` rule allows every document (`guardAll()`), reads the ids in that sort with `sortedIds()` (the read rule's `where` does not narrow it) and numbers them 1, 2, 3 with `renumberSortOrder()`; documents the sort does not list, such as drafts outside the perspective, follow in their old order. The endpoint passes `?locale=` and `?fallback=` for the sort. In a nested collection, a level is a part of the one order: its documents keep their order among themselves wherever the other levels' places fall, so a move works the same. `requireSameLevel()` reads the parents of the document and the neighbour with `levelsOf()` (`content/reads/read-documents.ts`), with drafts and in the request's locale, so an untranslated document has its fallback's parent, and rejects a neighbour in another level. With `sort`, `sortedIds()` reads only that level (`where: { [parent]: level }`), and `reslotSortOrder()` gives its documents the places they hold already, in the new order, so other levels keep theirs. A write that moves a document to another parent places it, too: see [content](../content/README.md#documents-of-a-nested-collection). The data and `updatedAt` stay; only the webhook hook of `afterChange` runs, for a published document, so a webhook gets an `update`. `check-schema.ts` reserves the field name `custom` in an orderable collection, because `sort: "custom"` and `where: { custom }` name the custom order. In another collection, `custom` stays a field name: `isOrderKey()` (`db/queries/filter-sql.ts`) decides.
