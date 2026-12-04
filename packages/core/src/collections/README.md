# Collections

This module defines collections and handles document operations. Local API methods bind operations to a CMS scope; HTTP endpoints expose those methods. Shared validation, hooks and persistence live in [content](../content/README.md).

## Follow a create

`POST /_tenon/collections/posts` flows through:

`endpoints/create.endpoint.ts` → `operations/local/create.local.ts` → `operations/create.operation.ts` → `content/writes/write-document.ts`

The local method checks that the collection exists, is writable, and supports drafts when requested. The operation enters the shared content lifecycle; the writer handles validation, hooks and persistence. A server call to `cms.create()` starts at the local method.

## Files

| Path                | Responsibility                                                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/`           | Collection options and `defineCollection()`, which preserves field and hook types.                                                           |
| `operations/local/` | Bind API methods to a scope and check collection-specific rules.                                                                             |
| `operations/`       | Run reads, writes, publish, unpublish, discard, delete, duplicate, copy-locale, remove-locale and sync-structure through the content engine. |
| `endpoints/`        | Parse HTTP requests and call the scoped local API. `routes.ts` groups public reads and writes.                                               |

`find.operation.ts` keeps list, newest-match and ID reads together because they share the read pipeline but pass different hook arguments. `count.operation.ts` runs `count` as its own operation, `"count"`: only `beforeOperation` and `afterOperation`, around `countDocuments()`. `GET /collections/:name/count` (`count.endpoint.ts`) MUST mount before `/:id` in `routes.ts`.

`POST /collections/:name/bulk` (`bulk.endpoint.ts`) checks `{ action, ids, locale?, allowBrokenLinks? }` with zod (at most `MAX_BULK_IDS`, 100) and calls the scoped `publish`, `unpublish` or `delete` once per distinct id, one after another. Each call is its own operation, so a failure rolls back only that document. A failure becomes `{ id, status, ...body }` through `errorReply()`, the mapping the error handler uses, and the route answers 200 with `{ done, failed }`. There is no bulk method in the local API: server code loops itself.

`config/columns.ts` checks a collection's table `columns` and its `thumbnailField`, which MUST name a top-level image field, when the CMS is defined (`checkColumns()` and `checkThumbnailField()`, from `checkSchema()`), and resolves the default columns (`tableColumns()`). `/schema` sends every collection with its resolved `view` (its own, else `admin.view`, else `"pane"`) and `columns`, so the admin needs no fallback. Drafts are enabled by default; set `drafts: false` on a collection to disable them. `schedule: true` lets editors schedule a publish or unpublish; it needs drafts, and [schedule](../schedule/README.md) owns the operation, local method and route.
