# http

The `/_tenon` API on Hono. It mounts the feature endpoints in a fixed middleware order and offers the helpers they share: body parsing, read options, query filters and error mapping. Caller lookup lives in [auth/get-caller.ts](../auth/get-caller.ts). It does not validate content or run hooks; handlers call the scoped local API, and the operations do that.

Endpoints live in their feature folders: `../collections/endpoints/`, `../jobs/endpoints/`, `../globals/endpoints/`, `../media/endpoints/`, `/schema` in `../schema/endpoints/read.endpoint.ts`, `/mcp` in `../mcp/endpoints/` and the preview cookie in `../preview/endpoints/`. Sessions live in `../auth/`; plugin mounting and middleware collection live in `../plugins/http/`.

## Follow a request

`createApp()` in `app.ts` runs every request through:

```
readCacheControl → siteCors → withCms → plugins' publicMiddleware → auth/* or open routes
        → csrf (skipped with an API key) → optionalSession → notModifiedRead → content reads
        → plugins' middleware (with a session) → content writes
        → session → apiKeyReach → protected routes
```

`readCacheControl()` wraps every route, the root routes (`/sitemap.xml`, `/robots.txt`, `/llms.txt`, OAuth discovery) included. It sets `Cache-Control` on every `GET` and `HEAD` answer that has none, errors included: `public, max-age=0, must-revalidate` for a 200 that every visitor gets, which is a read of a collection, global or media folders without a `read` rule, for a request that `isAnonymousRequest()` (`../auth/`) passes, without a user, a key or drafts; `private, no-store` for everything else. So no shared cache keeps drafts or picks a lifetime on its own, which Cloudflare's Workers Caching does for a 200 without the header. A route that sets its own header keeps it (`noStore`, `/content-version`, media files). It reads the target from the path, so a new route is covered without a change. With the `cache` option (`core.cacheMaxAge`), `notModifiedRead()` runs after `optionalSession()` and before the read routes. A shared read of a collection or global gets a weak `ETag` of the content version and the current `maxAge` window, and a matching `If-None-Match` gets a 304 before the read runs. The 304 sits behind CORS and the plugins' public middleware, so it carries the CORS headers. The tag is read before the read, so a publish in between gives an old tag, never a new tag on old content.

`siteCors` hands a request with an `Origin`, on a route a page of the site calls, to Hono's `cors()` before anything else runs; any other request passes untouched. The defaults allow the origin of `site.url`, with credentials and `content-type` as the one request header, and the host's `cors` option replaces them key by key. `withCms` binds the local API without a user, so public plugin middleware and routes get it. The open routes come next: auth status, invites, `/localization`, `/content-version`, public plugin routes, `/jobs/run` (a bearer secret, mounted only with `jobs.secret`), media files and the signed part route of an agent's upload, which a signature authorizes (see `../media/README.md`). They look up no caller; media files do it themselves, and only when a read rule exists. `optionalSession` looks up the caller once for every route below it: it sets `perspective`, a scoped `cms`, `user` with a session and `apiKey` with an API key. Content reads (collections, globals, media folders) and content writes come next, so their access rules decide (see `../access/`). Everything after `session` needs a session or a key, `/mcp` and `/agent-tokens` included, which mount with `mcp` only; an agent token counts as its user on `/mcp` alone, which `caller()` enforces; `apiKeyReach()` lets a key reach only `/schema` there, with `read` on `schema`, and the export and import routes, with any grant on `backup`. `errorHandler(core)` turns thrown errors into JSON responses through `errorReply()`, `ForbiddenError` into 401 or 403, and hands a 500 to `afterError`. The bulk route uses `errorReply()` for each document that fails.

## Follow a public read

`find.endpoint.ts` flows through:

`../auth/middleware/session.middleware.ts` → `query/where-from-query.ts` → `query/read-options.ts` → local API

`optionalSession()` picks the caller and perspective. `whereFromQuery()` turns the query keys that are no read option (`READ_QUERY_KEYS`) into a prototype-less `where`: `key=value` is equality, `key[op]=value` an operator, and `key[in]` and `key[notIn]` repeat. `hasDraft` takes `true` or `false`. Values are coerced to the field's type. The local API checks the operators. `find.endpoint.ts` splits `sort` at commas; `count.endpoint.ts` takes only the filters, `locale` and `fallback`. `readOptions()` parses `populate`, `depth` and `select` through `parse-populate.ts` and `parse-select.ts`. The local API applies the access rules, so the response is what the caller MAY read.

## Files

| Path                                  | Responsibility                                                                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `index.ts`                            | Exports `createApp()`.                                                                                                                                       |
| `app.ts`                              | `createApp()`: mounts `/sitemap.xml` and `/robots.txt` (`seo/`), then open, content and protected routes in order.                                           |
| `errors.ts`                           | `notFound()`, `errorReply()` and `errorHandler()`, which hide unexpected messages.                                                                           |
| `parse-body.ts`                       | `parseBody()`: JSON bodies; malformed JSON reads as `undefined`.                                                                                             |
| `attachment.ts`                       | `attachment()`: a `content-disposition` that downloads under a file name.                                                                                    |
| `sync-choice.ts`                      | `syncChoice()`: the `sync` of a structure switch body, or a `ValidationError`.                                                                               |
| `middleware/types.ts`                 | `Env`: the Hono context variables `cms`, `user`, `apiKey` and `perspective`.                                                                                 |
| `middleware/site-cors.middleware.ts`  | `siteCors()` and `CorsOptions`: Hono's `cors()` for `site.url` or the `cors` option, on the admin bar and content routes only.                               |
| `middleware/with-cms.middleware.ts`   | `withCms()`: binds the userless local API.                                                                                                                   |
| `middleware/json-only.middleware.ts`  | `jsonOnly`: 415 unless the body is JSON, for open routes that sign a visitor in.                                                                             |
| `middleware/no-store.middleware.ts`   | `noStore`: `Cache-Control: no-store` on every response of the routes it covers.                                                                              |
| `middleware/read-cache.middleware.ts` | `readCacheControl()`: `Cache-Control` on every `GET`, shared only for what every visitor gets. `notModifiedRead()`: the `ETag` and the 304 of content reads. |
| `query/read-options.ts`               | `readOptions()`: `populate`, `depth`, `select`, `locale`, `fallback`, `alternates`, `permalink` and `richtext`, or a 400.                                    |
| `query/parse-populate.ts`             | `parsePopulate()`: checks paths and hops against the schema. Groups, arrays, blocks and block names count no hop.                                            |
| `query/parse-select.ts`               | `parseSelect()`: the selection tree; `badSelectPath()` checks its keys.                                                                                      |
| `query/path-tree.ts`                  | `treeOf()`: dot paths to a null-prototype tree.                                                                                                              |
| `query/where-from-query.ts`           | `whereFromQuery()`: query keys to a typed `where` with operators; `READ_QUERY_KEYS`, the option names.                                                       |

Reads are public unless a read rule says otherwise; the preview cookie reads drafts only with a valid session. Content writes MUST stay behind CSRF and run their access rules; every other write MUST stay behind the session check. HTTP scopes never set `overrideAccess`. Query trees MUST use null-prototype nodes, so a `__proto__` segment cannot pollute `Object.prototype`. Media parses its own bodies and keeps `{}` for malformed JSON.
