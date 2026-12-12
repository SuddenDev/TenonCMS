# Media

The media library: uploads, the reserved `media` collection, storage adapters and image providers. On by default: an omitted `media` or `media: true` uses `default.ts`; `media: false` turns it off. Media documents are written through the [content](../content/README.md) engine (`content/writes/write-document.ts` and `remove-document.ts`), never through the generic collection API. Routes mount under `/media` in [http](../http/app.ts).

## Follow an upload

`POST /_tenon/media/uploads` and the requests after it flow through:

`endpoints/uploads.endpoint.ts` → `operations/uploads/create.operation.ts` → `put-part.operation.ts` → `complete.operation.ts`

`create()` checks size and type, runs `beforeUpload`, reserves a free key in `cms_uploads` and starts the upload in storage. It returns one URL per part: presigned for direct storage (S3), the part route for proxied storage (local). `putPart()` streams one part into storage and enforces its length. `complete()` first checks the part list: a storage without `keepsParts` (S3 and both kinds of R2) needs every part once with its ETag, and a wrong list throws before storage is touched, so the upload stays. `local()` keeps its parts and takes an empty list. Then it assembles the file, checks its size and image header, then creates the document, runs `afterUpload` and deletes the upload row in one transaction. On failure the file and the row go. With a `prerender` provider it renders variants after commit. `abort()` drops an unfinished upload. An upload that no client finishes or aborts expires after a day: `removeExpired()` aborts it on the next `create()` and on the first job clock tick after its expiry, which `create()` schedules with `wakeAtExpiry()`. `cms.media.upload()` (`upload.operation.ts`) runs the same steps without HTTP.

An agent's upload starts in the `create_upload` tool of [mcp](../mcp/README.md): `createSigned()` runs `create()` and signs each part URL of this site with `signPart()`, an HMAC of the upload id, the part number and an expiry of one day, keyed with `TENON_SECRET`. The agent's shell then sends the part with `curl -T`, without a credential and without a `Content-Type`, which the CSRF check would refuse. So `endpoints/signed-part.endpoint.ts` is mounted with the open routes, ahead of CSRF and the caller lookup. The signature is its only check: a request without `sig` falls through to the session route, a wrong or expired signature answers 403, and `findSignedUpload()` reads the row without an owner check, because only `create()` hands out a signature. A presigned storage URL is returned as it is. A staged import reuses `cms_uploads`, `putPart()` and `abort()` for its archive, in a dot folder that `findUpload()` skips.

## Follow a move

`cms.media.update(id, { folder })` enters `operations/update/update.operation.ts`. `placeOf()` (`place.ts`) works out the new folder, filename and key. In one transaction `update()` first checks the `update` rule, then `moveFile()` (`move-file.ts`) checks that the name is free, runs `beforeMove` and moves the file and its variants; then `update()` writes the document and runs `afterMove`. The transaction lifetime registers the inverse move before variants move. Outer rollback reverses moves in order, even after a nested update succeeds. `update()` checks the types of `alt`, `filename` and `folder` before the transaction. `renameFolder()` calls `update()` once per document and reports partial failures.

Deletion registers `deleteWithVariants()` and `afterDelete` with the same transaction owner. Pending deletions keep their filenames reserved across scopes of the instance in `library/names-in.ts`, so an upload or move cannot overwrite bytes still needed for rollback. Each key is released after its storage cleanup, before its hook runs. Commit hooks receive a fresh API. Upload creation registers resource abort; completion registers abort and file/row cleanup against a live connection after rollback, and schedules prerendering after outer commit using the current document key, or skips it if the document is deleted.

## Follow a download

`endpoints/download.endpoint.ts` → `operations/download-archive.operation.ts` → `storage.get()`

`GET /_tenon/media/download?id=<id>&folder=<path>` requires a session. Repeated `id` and `folder` parameters select originals; a single file uses `serveFile()` with range support. Folder or mixed selections enter `downloadArchive()`, which resolves matching documents and streams a ZIP through `client-zip`, retaining folder names and nested paths. Variants and unfinished uploads are excluded. Sources open one at a time and close when the download is cancelled. Selected empty folders produce directory entries, since folders have no database records. An empty folder parameter is invalid.

## Files

| Path                                              | Responsibility                                                                                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                                        | Public option, storage and provider types, the reserved collection and `mediaApi`.                                                             |
| `api.ts`                                          | `cms.media` of one scope.                                                                                                                      |
| `config/`                                         | `MediaOptions` / `ImagesOptions` and the reserved collection definition.                                                                       |
| `runtime/create-media-core.ts`                    | Resolves the option with defaults, checks presets and providers, builds the allowlist and the origin; `mediaOf()`.                             |
| `runtime/read-media.ts`                           | `loadMedia()` and `readMedia()`, which adds URLs with the global image options.                                                                |
| `runtime/run-media-hooks.ts`                      | Runs host hooks, then plugin hooks in registration order.                                                                                      |
| `runtime/image-attrs.ts`                          | `imageAttrs()` and `pictureAttrs()`: `<img>` and `<picture>` attributes of a populated image. Type imports only.                               |
| `operations/uploads/*.operation.ts`               | The upload steps `create`, `putPart`, `complete` and `abort` (with `discard()`), and `upload()` for the local API.                             |
| `operations/uploads/check-file.ts`                | Checks the announced size and type.                                                                                                            |
| `operations/uploads/place-file.ts`                | Runs `beforeUpload` and picks a free filename.                                                                                                 |
| `operations/uploads/parts.ts`                     | Part size, part count, part length, part URLs and `requireUploadParts()`, shared with staged imports.                                          |
| `operations/uploads/file-data.ts`                 | Document data of an assembled file, with image dimensions.                                                                                     |
| `operations/uploads/upload-row.ts`                | `findUpload()` and `ownUnexpiredUpload()`: the owner and expiry rule, shared with staged imports. `findSignedUpload()`: the expiry rule alone. |
| `operations/uploads/part-signature.ts`            | `signPart()` and `isSignedPart()`: the signed query of a part URL, verified in constant time.                                                  |
| `operations/uploads/create-signed.operation.ts`   | `createSigned()`: `create()` with absolute, signed part URLs for an agent.                                                                     |
| `operations/uploads/remove-expired.ts`            | Aborts uploads older than a day, the time the oldest expires, and the clock wake at an upload's expiry.                                        |
| `operations/uploads/chunks.ts`                    | Splits bytes or a stream into parts for `upload()`.                                                                                            |
| `operations/uploads/count-bytes.ts`               | `countBytes()`: counts the bytes of a stream and fails it past a limit, shared with the agent tools' fetch of a URL.                           |
| `operations/update/update.operation.ts`           | `alt` changes and moves in one transaction.                                                                                                    |
| `operations/update/place.ts`                      | The target place of a file and the free-name check.                                                                                            |
| `operations/update/move-file.ts`                  | Moves the original, registers its inverse, then moves variants.                                                                                |
| `operations/rename-folder.operation.ts`           | Moves every file of a folder. Only expected errors report their own message.                                                                   |
| `operations/folders.operation.ts`                 | Lists the folders of the files the caller MAY read.                                                                                            |
| `operations/download-archive.operation.ts`        | Streams selected originals into a ZIP and cancels the active storage read.                                                                     |
| `operations/delete.operation.ts`                  | Deletes the document; schedules files and hooks after outer commit.                                                                            |
| `operations/set-thumbnail.operation.ts`           | Stores the admin's thumbnail of a raster image, only without `media.images`.                                                                   |
| `operations/regenerate.operation.ts`              | Brings stored variants in line with the image options.                                                                                         |
| `library/names.ts`                                | Filename and folder rules, storage keys, free names, MIME matching and `typeOfFilename()`. Browser-safe.                                       |
| `library/names-in.ts`                             | Names used by documents and unfinished uploads, and pending deletions. Server-only: database and module state.                                 |
| `library/selection.ts`                            | Folder containment, recursive file selection and move destinations. Browser-safe.                                                              |
| `images/`                                         | Provider types, modifiers, variant selection, allowlist, `/img` path parsing and URL decoration.                                               |
| `images/ipx.ts`, `images/cloudflare.ts`           | Rendering providers; `tenoncms/media/ipx` and `tenoncms/media/cloudflare` (also `/cdn-cgi/image` URLs).                                        |
| `images/<url provider>.ts`                        | `vercel`, `netlify`, `imgix`, `cloudinary`, `imagekit`, `bunny`, `imgproxy`, `thumbor`.                                                        |
| `images/provider-params.ts`                       | Maps modifiers to a provider's parameter names in a stable order.                                                                              |
| `variants/thumbnail.ts`                           | The thumbnail's variant id, URL and checks (WebP or JPEG, 200 KB, 1024 px).                                                                    |
| `variants/keys.ts`                                | Variant key layout and listing.                                                                                                                |
| `variants/render-variants.ts`                     | Renders and stores one or many variants.                                                                                                       |
| `variants/move-variants.ts`, `delete-variants.ts` | Moves or deletes a file with its variants.                                                                                                     |
| `variants/remove-orphans.ts`                      | Deletes variants of files that no longer exist.                                                                                                |
| `endpoints/routes.ts`                             | Groups the routes: `files` and `signed` before the caller lookup, `reads` and `writes` behind it.                                              |
| `endpoints/signed-part.endpoint.ts`               | `PUT /uploads/:id/parts/:n` with `exp` and `sig`: one part of an agent's upload, authorized by the signature.                                  |
| `endpoints/*.endpoint.ts`                         | One Hono sub-app per capability.                                                                                                               |
| `endpoints/serve-file.ts`                         | Range responses, the sandbox headers, and the `Cache-Control`, `ETag` and 304 answer of every served file and variant.                         |
| `endpoints/request-context.ts`                    | Body parsing and the user scope.                                                                                                               |
| `storage/types.ts`                                | Storage adapter contract.                                                                                                                      |
| `storage/write-file.ts`                           | `writeFile()`: a stream into storage from the server, in parts when it is long.                                                                |
| `storage/local/index.ts`                          | `local()`, `tenoncms/media/local`: file reads, writes, moves and listing.                                                                      |
| `storage/local/disk.ts`                           | Safe paths under the directory and removal of empty folders.                                                                                   |
| `storage/local/uploads.ts`                        | Uploads through one temp file per upload under `.tmp/`.                                                                                        |
| `storage/s3/index.ts`                             | `s3()`, `tenoncms/media/s3`: object reads, writes, moves and listing. Without `publicUrl`, core serves files.                                  |
| `storage/s3/client.ts`                            | Signed requests and URLs for one bucket, with fixed keys or renewed temporary credentials.                                                     |
| `storage/s3/multipart.ts`                         | Multipart uploads to presigned URLs, and multipart copies above 5 GB.                                                                          |
| `storage/s3/encoding.ts`                          | RFC 3986 key paths and XML text.                                                                                                               |
| `storage/r2/index.ts`                             | `r2()`, `tenoncms/media/r2`: R2 through a bucket binding with proxied uploads, or through `s3()` with API keys.                                |
| `default.ts`                                      | Local storage in `./.uploads`, originals only; `tenoncms/media/default`.                                                                       |
| `workerd.ts`                                      | What Workers resolve for local, IPX and the default: errors instead of Node code.                                                              |

The storage and provider files are their own package entries, so `node:fs`, `ipx` and `node:crypto` never reach a bundle that does not import them. `ipx` is an optional peer dependency. The URL providers port Nuxt Image's modifier mappings.

Rules:

- Media documents change only through the media API. The local API's `create`, `update` and `delete` reject `media`, so the generic routes and `cms.create('media')` answer 400.
- Create, update and delete check `media.access` first, inside the transaction, before any hook or storage effect. A denied caller gets the same answer for an unknown id.
- Storage creation and moves precede database writes and compensate on failure. Deletion commits the document and reference effects before storage cleanup. A failure leaves at most a stray object in storage, never a document that points to a missing file.
- `cms_uploads` holds uploads in progress: it reserves the key and binds the upload to its user. Another user's upload answers 404. A signed part URL is the one exception: it stands for the user who started the upload, for that part only. Starting and completing the upload still need the user.
- Media documents live in `cms_documents`. `cms_media_key_idx` keeps `key` unique; `/files` and `/img` look documents up with `mediaByKey()`, which uses it.
- Variants live under `.variants/<key>/<modifiers>`, so `storage.list('.variants/<key>/')` finds one file's variants. Regeneration uses this layout for orphan cleanup.
- `.variants` and `.tmp` are reserved folder names.
- `/files`, `/img` and `/thumbnail` send an `ETag` from `mediaCacheHeaders()` and answer a matching `If-None-Match` with `notModified()`, after the access check and before any storage read. The tag is the row's id, `updatedAt` and `size`, so another file at the same key gets another tag. A variant's tag adds its modifier id and is weak. A new thumbnail leaves the row unchanged, so its tag adds the stored size and `/thumbnail` opens the file before it answers 304. `/download` sends `private, no-store` and no tag.
- `variantsFor()` (`images/variants-for.ts`) leaves out every `srcset` width that the image does not reach. When it leaves one out, the last entry is the image at its own width, with the plain modifiers of `modifiersFor()`. Those are in the allowlist, which is built without an image width. A width of the image's own is not, so `/img` would refuse it.
- Without `media.images`, the admin makes a thumbnail of each raster image in the browser and stores it as the variant `thumbnail` through `setThumbnail()`. `GET /thumbnail/<key>` serves it, or redirects to the original. `regenerate()` keeps only thumbnails then and counts the missing ones in `needsThumbnail`, which the admin's "Create missing previews" asks per file; with a provider it deletes them as stale variants. Developers run `regenerate()` through `tenon media regenerate`; the admin has no regenerate action for providers. With `--url`, the CLI calls `POST /:id/regenerate` once per file, which skips the orphan cleanup of a run without an id.
- S3 multipart completion MUST set `Content-Type: application/xml` before signing its XML body, including completion of multipart copies.
- `decorate()` (`images/decorate.ts`) gives every read its URLs: content reads, link targets and rich text images, and `readMedia()`. Relative URLs (`/_tenon/media/files`, `/img`, `/thumbnail`, a provider's path) get `MediaCore.origin` only when `site.url` is set, `auth.baseURL` is a string, and their origins differ. An embedded host and a dynamic base URL keep relative URLs. Absolute URLs stay as they are. The provider gets the stored URL of the original, never the prefixed one. An image above `images.maxSize` keeps the original as `src`. `withDefaults()` in `runtime/create-media-core.ts` lowers that limit to the provider's `maxSize`: 20 MB for `cloudflare()` with a binding, the input limit of Cloudflare Images.
