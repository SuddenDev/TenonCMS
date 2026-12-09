---
title: "Tenon 0.31: table view, filters and bulk actions"
description: Collections get a table view with filters, bulk actions and CSV export. Editors drag documents into their own order, and a full backup moves between databases.
date: 2026-12-06
category: Releases
image: /images/admin-table-view-light.webp
authors:
  - name: Dominik Tampe
    to: https://dtampe.com
    target: _blank
    avatar:
      src: https://github.com/SuddenDev.png
      alt: Dominik Tampe
---

With Tenon 0.31, editors work through collections of many short documents, like comments or orders, in a table. Your code gets the same tools: more filters, sorting, a count and bulk changes.

::warning
This release has one breaking change: an icon name MUST be a current Lucide name. See [Breaking changes](#breaking-changes).
::

## New features

### A table view for collections

The admin lists the documents of a collection in one of two views. The pane view stays the default. The new table view shows the documents full width, with a column for each field. Editors search, filter and sort it, publish or delete many documents at once and export a CSV file.

:themed-image{light="/images/blog/tenon-0-31-table-filter-light.webp" dark="/images/blog/tenon-0-31-table-filter-dark.webp" alt="Comments in the table view with the filter Approved is No: three of five comments are selected, and a bar offers to delete them"}

To use the table view for a collection, set `view: "table"`:

```ts [cms/collections/comments.ts]
export const comments = defineCollection({
  view: "table",
  columns: ["body", "name", "approved", "post", "createdAt"],
  fields: {
    // ...
  },
});
```

`columns` sets the columns editors see first. Editors show, hide and move columns, and the browser remembers their choice. See [Pane view and table view](/docs/core/customization/admin#pane-view-and-table-view).

### A custom order for documents

With `orderable: true`, editors put the documents of a collection in their own order. They drag a row or a card, or press Alt with the up or down arrow key. A move works with filters and search on. See [Custom order](/docs/core/customization/admin#custom-order).

### Restore a backup into another database

You can now restore a full backup into another kind of database. A site moves between SQLite, Postgres and PGlite with its content, users, API keys, invites and jobs:

1. Back up the site with `npx tenon backup`.
2. Point `database` in `tenon.config.ts` to the new database.
3. Restore the file with `npx tenon restore`.

See [Move to another database](/docs/core/operations/backup-and-restore#move-to-another-database).

## API updates

### Count, sort and change documents in bulk

The local API and the client have new filter operators, sorting, `count()` and `bulk()`. The table view runs on them, and your code can use them too:

```ts
const where = { category: { in: ["news", "guide"] }, publishedAt: { gte: "2026-01-01" } };

const posts = await client.find("posts", { where, sort: "-publishedAt", limit: 10 });
const total = await client.count("posts", { where });

const { done, failed } = await client.bulk("posts", "publish", ids);
```

`bulk()` publishes, unpublishes or deletes up to 100 documents in one request. Each document keeps its own access rules and hooks, and one that fails does not stop the others. See [Filters](/docs/core/reference/api/client#filters) and [Bulk changes](/docs/core/reference/api/client#bulk-changes).

## Improvements

- **Images in the pane view.** Set `thumbnailField: "hero"` to show the image of the `hero` field next to each document in the list. See [Show the image in the admin list](/docs/core/content-modeling/fields/image#show-the-image-in-the-admin-list).

  :themed-image{light="/images/admin-pane-view-light.webp" dark="/images/admin-pane-view-dark.webp" alt="Posts in the pane view: the list of posts with their images next to the open post"}

- **Pane widths.** The admin remembers the width of its panes in the browser.
- **A check for shared PGlite folders.** PGlite does not lock its folder, and two processes on one folder lose each other's writes without an error. Tenon now refuses a PGlite folder that another process holds.

## Breaking changes

### Icon names

The admin now loads views and icons on demand. Because of that, an icon name MUST be a current [Lucide](https://lucide.dev/icons) name. Old names such as `trash-2`, `heading` or `circle-alert` fail the typecheck and show a question mark in the admin.

Run the typecheck of your project after the upgrade and replace each name it reports.

## Upgrade

```sh
npx tenon upgrade
```

For the full list of changes, see the [GitHub release](https://github.com/SuddenDev/TenonCMS/releases/tag/v0.31.0).
