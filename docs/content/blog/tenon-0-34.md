---
title: "Tenon 0.34: Nested views and minor improvements"
description: Editors see which page sits inside which, drag pages between levels and pick the view they like. Tenon also runs on the alpha of Nuxt 5.
date: 2026-12-28
category: Releases
image: /images/blog/tenon-0-34-cover.jpg
authors:
  - name: Dominik Tampe
    to: https://dtampe.com
    target: _blank
    avatar:
      src: https://github.com/SuddenDev.png
      alt: Dominik Tampe
---

Happy holidays everyone!

With Tenon 0.34, editors see the structure of your site in the admin. Subpages show inside their parent page, and a drag moves a whole section. Developers can use the same nesting for their own collections and try Tenon on the alpha of Nuxt 5. The release also fixes bugs, most of them in the admin.

::warning
This release has a breaking change for sites with the pages preset: a page can go live only after its parent. See [Breaking changes](#breaking-changes).
::

## TL;DR

- **Nested pages.** The pane view shows one pane per level, and the table view shows a tree. In an `orderable` collection, editors drag documents between levels.
- **Nesting for your own collections.** One option, `nested`, does the same for events with sessions or categories with subcategories. `maxDepth` limits the levels.
- **A view for each editor.** Editors switch a collection between panes and table, and the browser remembers their choice.
- **Nuxt 5.** Tenon runs on the alpha of Nuxt 5 and on Nitro 3. Nuxt 4 projects need no change.
- **Bug fixes.** Forms without drafts ask before you lose an edit, passkeys work on Nuxt with Cloudflare, and globals with scheduled publishing open in the admin.

---

## New features

### See your pages as a tree

The admin used to list all pages in one flat list. It now shows which page sits inside which. In the pane view, each level opens in its own pane, with the number of subpages next to each page:

:themed-image{light="/images/nested-pane-view-light.webp" dark="/images/nested-pane-view-dark.webp" alt="Nested pages in the pane view: one pane each for Services, Web development and Frontend, next to the open page"}

The table view shows the same pages as a tree that editors expand and collapse:

:themed-image{light="/images/nested-table-view-light.webp" dark="/images/nested-table-view-dark.webp" alt="Nested pages in the table view: a tree with the pages of Services and Company expanded"}

When you open a page from the table, the breadcrumb shows all its parents, each with a link. On a phone, the admin shows one level at a time.

Sites with the pages preset get this without a change to the config. See [Nested collections](/docs/core/content-modeling/nested-collections#in-the-admin). Thank you, [Max (@maxdzin)](https://github.com/maxdzin), for the idea in [#53](https://github.com/SuddenDev/TenonCMS/issues/53) and for building the first version in [#88](https://github.com/SuddenDev/TenonCMS/pull/88)!

### Drag documents to another level

In a collection with `orderable: true`, editors drag a document to another place or into another parent, in both views. The documents inside it move along:

:themed-image{light="/images/nested-move-light.webp" dark="/images/nested-move-dark.webp" alt="The page Consulting dragged between Frontend and Backend, with a line at its new place inside Web development"}

Without `orderable`, editors change the parent in the form. A published document that moves to another parent gets a draft first, so your site changes when you publish it. See [Move a document](/docs/core/content-modeling/nested-collections#move-a-document).

### Nest your own collections

Any collection can hold documents inside documents. Add a relation to the collection itself and name it in `nested`:

```ts [cms/collections/events.ts]
import { defineCollection } from "tenoncms";

export const events = defineCollection({
  titleField: "title",
  nested: { parent: "parent", maxDepth: 3 },
  fields: {
    title: { type: "text", required: true },
    parent: { type: "relation", collection: "events", onDelete: "restrict" },
  },
});
```

`maxDepth` is optional and counts the top level. With three levels, a conference holds a track, and the track holds a session. Tenon refuses a move that would put a document deeper. For pages, pass the limit to the preset: `pagesPreset({ nested: { maxDepth: 3 } })`.

See [Set it up](/docs/core/content-modeling/nested-collections#set-it-up) and [Limit the levels](/docs/core/content-modeling/nested-collections#limit-the-levels).

### Let editors choose the view

Editors can now switch a collection between the pane view and the table view in the **…** menu of the list. The browser remembers the choice for each collection. Each collection starts with the panes, and screens narrower than 640 px always show them.

To keep one view for everyone, set `view: "pane"` or `view: "table"` on the collection. Collections with one of these values keep it after the upgrade. See [Pane view and table view](/docs/core/customization/admin#pane-view-and-table-view).

### Try Nuxt 5

Tenon now runs on the alpha of Nuxt 5 and on Nitro 3, its new server engine. The module detects the Nitro version. For Nuxt 5, change two things:

1. Add `nitro` to your `devDependencies`.
2. In `tenon.config.ts`, import `useRuntimeConfig` from `nuxt/server`:

   ```ts [tenon.config.ts]
   import { useRuntimeConfig } from "nuxt/server";
   ```

On Cloudflare, `nuxt dev` on Nuxt 5 runs the CMS in the Durable Object, like production. On Vercel, Nitro 3 turns the jobs task into a cron job that runs every minute, and the Hobby plan rejects it. Set `tenonCms: { jobs: false }` there.

Nuxt 4.6 or later stays the recommended version until v5 is released. V4 will stay supported for a while though. See [Supported Nuxt versions](/docs/guide/frameworks/nuxt#supported-nuxt-versions). Thank you, [Max (@maxdzin)](https://github.com/maxdzin), for the detailed report in [#89](https://github.com/SuddenDev/TenonCMS/issues/89).

---

## API updates

- **Count nested documents.** `countNested("events", ids)` returns how many documents sit directly inside each id. The local API, `createClient()` and `createReadClient()` have it, and the HTTP route is `/collections/:name/nested-counts`. The client and the route take up to 100 ids. See [Count nested documents](/docs/core/content-modeling/nested-collections#count-nested-documents).
- **A code for blocked writes.** When nested documents block a write, Tenon throws a `ConflictError` with the code `NESTED`, and `references` lists them. Over HTTP, the status is `409`. See [`ConflictError`](/docs/core/reference/errors-and-types#conflicterror).

---

## Improvements

- **A clearer parent picker.** The path in front of the slug opens the list of parent pages, but it looks like plain text. With `appearance: "button"` on the slug field, it shows as a button with an icon. See [Appearance](/docs/core/content-modeling/fields/slug#appearance). Thank you, [Max (@maxdzin)](https://github.com/maxdzin), for reporting it in [#51](https://github.com/SuddenDev/TenonCMS/issues/51).

  :themed-image{light="/images/fields/slug-parent-button-light.png" dark="/images/fields/slug-parent-button-dark.png" alt="The slug field with the parent path as a button"}

- **Imports in the admin.** The result or the error of an import now stays on the Backup page. The admin asks before you leave the page during an import, and the browser asks before the tab closes.
- **Links that keep a query.** The `suffix` of a link can start with `&`. It adds to the query that the URL has, for example `&ref=hero` on the URL of a file. See [Picking a target](/docs/core/content-modeling/fields/link#picking-a-target).

---

## Bug fixes

- **Unsaved edits.** A form without drafts lost its edits when you left it, changed the language or switched between **Drafts** and **Published**. The admin now asks first.
- **Translations.** A switch from **Drafts** to **Published** could drop the text you typed last on the Translations page. The admin now saves it first.
- **Globals with scheduled publishing.** A global with `schedule` and drafts did not open in the admin. It now opens.
- **Globals that fail to load.** The page stayed empty. It now shows the error and **Retry**.
- **Passkeys on Nuxt with Cloudflare.** The Worker stopped at startup with `tsyringe requires a reflect polyfill`. It now starts without a workaround in `nuxt.config.ts`.
- **Page cache on Nuxt 4.6.0 and 4.6.1.** With the `cache` option on, these versions stored no pages, so each visit rendered the page again. The cache now works on them.
- **Several uploads at once.** An image or file field with `many` kept only the last file you uploaded. It now keeps all of them.
- **Live preview after a new URL.** After a save that changed the URL of a document, previews in other tabs showed the old content. They now read the page again.
- **Live preview after a discard.** When a discard of all languages deleted a document, the preview kept treating it as saved. The admin now tells the preview that the document is gone.
- **Links to settings.** Some links opened a global from the Settings page without the Settings list. All links now open it next to the list.
- **Users.** After a failed removal, the admin went back to the list as if the user was gone. It now stays on the user.
- **Dates.** The dates of users, invites, API keys, passkeys and agents ignored the time zone in the user's settings. They now follow it.
- **Missing error messages.** The admin showed nothing when it could not load linked documents, create missing media previews or read the session on the pages that connect an agent. It now shows an error.

---

## Breaking changes

### Pages need a published parent

`pagesPreset()` now sets `nested`, so Tenon checks the levels when someone creates, publishes, unpublishes or moves a page. This affects editors, scheduled jobs and scripts that write pages:

- You MUST publish a page before the pages inside it.
- You MUST unpublish or move the pages inside a page before you unpublish it.
- In code, `reorder()` moves a page only within its level. To move it to another level, update its parent first.

Bulk requests put parents and subpages in the right order. Pages that break a rule already stay online and editable. See [Parent rules](/docs/core/content-modeling/nested-collections#parent-rules) for the full list, with drafts and languages.

If you replaced the `parent` field of the preset, your field MUST have `onDelete: "restrict"`, point to the same collection and hold one id. It MUST NOT be `required`. Otherwise, `defineCms()` throws at startup and names the problem.

The preset has no option to turn the rules off. To keep pages without them, define the collection yourself with `page()` and leave out `nested`. See [Build your own](/docs/core/content-modeling/presets/pages#build-your-own).

## Upgrade

```sh
npx tenon upgrade
```

For the full list of changes, see the [GitHub release](https://github.com/SuddenDev/TenonCMS/releases/tag/v0.34.0).
