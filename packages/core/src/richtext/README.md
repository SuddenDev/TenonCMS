# Rich text

Owns the Tiptap document format, feature policy and rendering. Embedded CMS references follow the shared rules of the [links](../links/README.md) module: URL safety, target resolution, the publish check and deletion. This module keeps the Tiptap parts: walking the document, image `src`/`srcset` and stored JSON. The field contract stays in [schema](../schema/fields/richtext.ts), the editor in `packages/admin`, and the framework components in [integrations](../integrations/README.md). The [content engine](../content/README.md) calls this module during reads, writes and deletion.

## Follow a write

`content/writes/prepare-data.ts` → `writes/prepare-richtext.ts` → `runtime/validation.ts`

`prepareRichtext()` strips read decoration, keeps server-owned deletion markers (`keepDeletedMarker()` from links) and validates changed published content. Before saving, `content/writes/persist-document.ts` calls `links/integrity/check-links.ts` to check document and image targets in the write transaction.

## Follow a read

`content/reads/read-results.ts` → `reads/resolve-richtext.ts` → `runtime/walk.ts`, then `reads/render-fields.ts` → `runtime/render.ts`

`resolveRichtext()` loads the targets through `resolveLinkTargets()` from links, using the caller's locale and perspective, then decorates the nodes. `runtime/render.ts` turns validated JSON into HTML without fetching references or mounting an editor.

`renderRichtextFields()` is the last stage of a read with the output `html`. It replaces every rich text value with HTML, also in groups, arrays, blocks and populated documents, with the `schema` of the registered extensions. It resolves the values that population skipped, so `populate: false` has links too. A value that cannot render becomes `""` and logs an error, so one document does not fail a list.

The output is the read's `richtext` option, else `core.richtextOutput` from `richtext.output` (`config/output.ts`), else `html`. What needs JSON MUST ask for it: the admin's client (`shared/api.ts`), the MCP tools (`readsOf()`) and code that writes a value back. Write results do not pass `readDocs()` and stay JSON. A write of HTML fails with a hint.

The live preview gets both outputs of a draft, and `merge()` picks the one the page reads. See [preview](../preview/README.md).

Deletion goes through `links/integrity/break-links.ts` in the deletion transaction.

## Field configuration

A `richtext` field stores a normal Tiptap JSON document, without an HTML copy or a wrapper:

```ts
body: { type: 'richtext' }
summary: { type: 'richtext', allowed: ['bold', 'italic', 'link'] }
plain: { type: 'richtext', allowed: [] }
```

Omitting `allowed` enables `RICHTEXT_DEFAULTS` and every registered plugin feature. Renderers enable every feature and both class places, so stored content renders whatever the field allows. The feature names are `heading`, `bold`, `italic`, `underline`, `strike`, `subscript`, `superscript`, `code`, `codeBlock`, `bulletList`, `orderedList`, `taskList`, `blockquote`, `horizontalRule`, `textAlign`, `color`, `highlight`, `table`, `link`, `image`, and plugin registration keys. Paragraphs, text, line breaks, undo/redo and pane expansion are always available. List and table dependencies are automatic. Rich text cannot be used in `where` or as a unique field.

Changed published content must fit the enabled schema. Drafts keep the CMS's loose validation, with structural and URL safety checks. Publishing validates their schema and targets. In the editor, `pruneRichtext()` hides saved marks and attributes the field does not offer, and the next edit removes them. A cleared editor (Tiptap's `isEmpty`) writes `null`. Unsupported saved nodes stay read-only, with their original JSON intact. Unchanged published values can pass through unrelated writes after a configuration change. Restore the extension or explicitly migrate content to edit it again.

## Classes

A field's `classes` add `attrs.class` to paragraphs and headings (`block`) and a `textClass` mark (`text`). The schema only knows that the attribute exists; `validateRichtext()` checks the names against the field. `checkRichtextField()` checks the list at startup. The admin editor renders classes as `data-class` (`ClassPlaces.attribute`), so a host class cannot style the admin.

## Relations and URLs

A link mark or image node holds `attrs.reference: { collection, id }`. A manually entered link instead holds `attrs.href`. A link mark with a reference MAY hold `attrs.suffix`, a query or fragment that `isLinkSuffix()` accepts; a read appends it to `href` with `withSuffix()`. A URL link holds its query and fragment in `href`, so a suffix without a reference is rejected. Link targets support `_self`, `_blank`, `_parent` and `_top`; new-tab links receive `noopener noreferrer`. HTTP(S), email, telephone, relative paths and fragments are supported. Executable schemes are rejected.

`populate: false` with `richtext: 'json'` returns the stored JSON. Normal population decorates referenced links with the current collection `permalink` in `attrs.href`, and images with `attrs.src` and `attrs.srcset`. Collection preview URLs are never used as public link destinations. Resolution respects the read's perspective and locale, batches target loads by collection and runs target read hooks. It does not embed target documents or private fields. `attrs.broken` marks an unavailable target. Image alt text remains authored content.

`storedRichtext()` removes read decoration for saving. The write pipeline also removes it. Reference identities survive HTML clipboard operations through `data-cms-reference` attributes.

The protected `client.links.search({ query, locale })` method returns collection sections containing at most 20 title matches each. It searches only collections with a `permalink`. `client.links.resolve(document, { locale })` decorates unsaved editor JSON without writing anything. Both read in the perspective of the preview cookie, like every other read. `safeRichtextUrl()` is `safeLinkUrl()` from links.

## Deletion

Deleting a target with incoming rich-text references throws `LinkedContentError` (HTTP `409`, `code: 'LINKED_CONTENT'`) with owner, field, locale and draft details. Confirming in the admin retries with `{ allowBrokenLinks: true }`. Trusted callers can pass the same option to `cms.delete`, `cms.media.delete` or `cms.discard`.

The check and deletion share a transaction. Confirmed deletion preserves the reference and text, recording `reference.deleted: true` in every affected published/draft/locale value. Images remain repairable placeholders. This metadata is server-owned; writes cannot invent it. Existing broken references can remain when a document is edited or published. Ordinary relation restrictions and media storage cleanup timing still apply.

Reverse discovery (in links) scans JSON only for owners whose schemas contain rich text or `link` fields. It needs no database migration. Add an index if the number or size of those owners makes deletions slow.

## Plugin extensions

A plugin or host adds `richtext.extensions` entries, at the top level of `defineCms()` or `definePlugin()`. Each entry has a DOM-free `schema` Tiptap extension (or array) and a literal `clientRef()` called `client`:

```ts
richtext: {
  extensions: {
    notice: {
      schema: Notice,
      client: clientRef('my-plugin/admin#notice'),
    },
  },
}
```

The browser export is `{ extensions: [Notice], controls?: [...] }`. Each control has a translated `label`, `run(editor)` and optional `active(editor)` / `disabled(editor)`. Browser implementations MUST use the same persisted node/mark names, attributes and content rules as their server schema. DOM node views belong only in the browser implementation. Attribute validators belong in the shared schema. Duplicate feature or extension names throw. Built-in feature names are reserved.

`config/merge-richtext.ts` merges the registrations in plugin order, then the host's, into `core.richtext`. Writes and `checkRichtextConfig()` read them there. At startup the check builds the Tiptap schema only of fields that use a registered extension, because each built-in feature is valid without the others. The admin's merge copies only the `client` halves into the `/schema` descriptor.

The server schema stays on the server; `/schema` sends only the browser reference. Missing browser code or incompatible saved JSON prevents editing without changing the stored value. The bundled example plugin demonstrates `exampleNotice` in its `quotes.notes` field.

## Rendering

The frontend components put the HTML of a read, or Tiptap JSON, in an unstyled `<div>` (or the `as` element), both on the server and in the browser. They accept `content` (including `null` or `undefined`), optional `extensions` keyed by feature, and normal wrapper attributes. Vue also covers Nuxt. No editor is mounted and no admin typography is included.

```astro
---
import { Richtext } from "tenoncms/astro/components";
---

<Richtext content={post.body} class="prose" />
```

```vue
<script setup lang="ts">
import { Richtext } from "tenoncms/richtext/vue";
defineProps<{ post: { body: import("tenoncms/richtext").RichtextDocument | null } }>();
</script>

<template>
  <Richtext :content="post.body" class="prose" />
</template>
```

```tsx
import { Richtext } from "tenoncms/richtext/react";

<Richtext content={post.body} className="prose" />;
```

HTML content is shown as it is: it needs no renderer, no `extensions` and no populated read. The rest of this section is about JSON. Use populated JSON for current media and internal-link URLs. The components do not fetch references themselves. Vue and React re-render when their content changes, including documents returned by the preview helpers.

The renderer brings Tiptap along, about 130 KB compressed, so the Vue and React components MUST NOT import `render.ts`. They use `richtextRenderer` from the package import `#tenon/richtext-renderer`. A server gets `renderer.ts` and renders at once. A browser gets `renderer.browser.ts`, whose `load()` imports the renderer on demand:

- During hydration the HTML of the server stays, until `content` changes (React: is another object). A change of `extensions` alone does not render again.
- Changed content shows the old HTML until the renderer is there.
- New content in the browser, such as after a client navigation, waits for the renderer: a Vue component inside a `Suspense` holds it back, every other one stays empty for that moment.

The `workerd` and `edge-light` conditions come before `browser` in `imports`, because bundlers for these servers set `browser` too. A bundler that still picks the browser file for a server gets a promise: Vue and React's streaming renderers wait for it.

`renderRichtext(content, extensions?)` from `tenoncms/richtext` returns the same HTML for other templates. It uses Tiptap's static renderer, escapes text and attributes, validates URLs and rejects unsupported content rather than dropping it. Custom extensions MUST be trusted, work without a DOM and supply `renderHTML`; editor node views are not used. Pass their schema extensions as `{ featureName: [Extension] }`. The renderer does not change the input JSON.

Building the Tiptap schema costs more than rendering a document, so `renderRichtext()` keeps one setup (the extension list and its schema) per list of feature names. A call reuses it while it passes the same extension instances, in a new `extensions` object or not. Create custom extensions once, at module level: an extension created inside a render, such as `Notice.configure()`, builds the schema again on every call. The content check still runs on every call, because the function also takes JSON that no write validated.

`richtextExtensions()` remains available for hosts that use Tiptap's rendering tools directly.

## Files

| Path                          | Responsibility                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------- |
| `index.ts`                    | Public exports for `tenoncms/richtext`.                                           |
| `config/types.ts`             | Document, reference, extension registration and editor contracts.                 |
| `config/output.ts`            | The `html` or `json` output of reads: its types and the `richtext.output` option. |
| `config/merge-richtext.ts`    | Merges plugin and host extensions; rejects duplicate names.                       |
| `config/check-config.ts`      | Field feature checks after plugin registrations merge.                            |
| `runtime/extensions.ts`       | Built-in Tiptap features and the shared editor/server schema.                     |
| `runtime/validation.ts`       | JSON shape, URL safety, feature and content checks.                               |
| `runtime/walk.ts`             | Document traversal, reference extraction and stored JSON.                         |
| `runtime/render.ts`           | Validated HTML rendering for frontend components and direct callers.              |
| `runtime/renderer.ts`         | `richtextRenderer` for servers: `renderRichtext()` at once.                       |
| `runtime/renderer.browser.ts` | `richtextRenderer` for browsers: loads `render.ts` on demand.                     |
| `reads/resolve-richtext.ts`   | Link and image URL decoration from the resolved targets.                          |
| `reads/render-fields.ts`      | The HTML of every rich text value in read documents.                              |
| `writes/prepare-richtext.ts`  | Write normalization, deletion markers and content validation.                     |

Internal browser code MUST use type-only imports from `config/types.ts` and import runtime functions from their leaves. Runtime files MUST stay free of the CMS runtime and database imports. The public export names and package paths stay independent of this source layout. The admin lazy-loads the rich-text field and its Tiptap dependencies.
