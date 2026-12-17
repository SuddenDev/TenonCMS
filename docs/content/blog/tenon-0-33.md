---
title: "Tenon 0.33: Faster sites and easier translations"
description: Cache your rendered pages, send less code to visitors and start the server faster. Editors translate the short texts of your site on a new page in the admin.
date: 2026-12-17
category: Releases
image: /images/blog/tenon-0-33-cover.jpg
authors:
  - name: Dominik Tampe
    to: https://dtampe.com
    target: _blank
    avatar:
      src: https://github.com/SuddenDev.png
      alt: Dominik Tampe
---

Tenon 0.33 makes your site faster and easier to translate. Most of the work went into performance, from the start of the server to the images on a page. Editors get a new page for the short texts of your site, such as "Send" or "Read more". The release also fixes bugs, two of them from community tickets.

::warning
This release has breaking changes. Reads return rich text as HTML instead of JSON, and a content delivery network (CDN) in front of your site keeps HTML only from routes that send a `public` header. See [Breaking changes](#breaking-changes).
::

## TL;DR

- **Cached pages.** One option keeps your rendered HTML in the cache of Cloudflare, Vercel, Netlify or your Node server. A publish still shows within about five seconds. The cache is fully optional and off by default.
- **Faster pages and servers.** Visitors get the main image first (in blocks) and load none of the editor's code, so Tenon adds only around 2 KB (gzip) of JS to a page if visual editing is enabled. On an up-to-date database, Tenon starts with two reads and no write, and it runs fewer queries for a localized page. The server bundle of the Nuxt starter on Cloudflare is less than half its old size.
- **Rich text as HTML.** Reads return HTML that you can put on the page as it is. JSON keeps working too, but by default you won't need Tiptap to render rich text anymore.
- **Translations in the admin.** Editors translate the short texts in your templates, such as "Send" or "Read more", on a new page. It shows which texts each language is missing.
- **Bug fixes.** The Nuxt dev server works with Nuxt UI, localized sites list the right parent pages, and an invalid API key gets a `401`.

---

## New features

### Cache the rendered pages of your site

Tenon can now keep the rendered HTML of each URL and answer the next visitor without a render. The cache is fully optional: without the `cache` option, Tenon caches no pages. To turn it on, set how many seconds the HTML may stay:

```ts [tenon.config.ts]
export default defineCms({
  cache: { maxAge: 3600 },
});
```

You do not need to purge the cache: when published content changes, visitors get fresh HTML within about five seconds. On a site without visitors for a while, the first one can get the old HTML once. Signed-in visitors always get a fresh render, so editors see their changes and a draft never reaches the cache.

The cache works with Astro, Nuxt and TanStack Start, and it uses what the host offers:

- **Cloudflare**: the cache of the data center. Your site needs a custom domain.
- **Vercel**: the Runtime Cache.
- **Netlify**: the cache of Netlify Functions.
- **Node and other hosts**: up to 64 MB in the memory of the server process.

In Astro and Nuxt, you set only the option. In TanStack Start, you also add a server entry. The dev server never caches. See [Cache](/docs/core/building-your-site/cache).

### Read rich text as HTML

A read now returns a rich text field as an HTML string. You can put it on the page, in a feed or in an email without a renderer:

```ts
const post = await cms.findById("posts", id);
post?.body; // "<h2>Hello</h2><p>First post.</p>"
```

To get the Tiptap JSON, pass `richtext: "json"` to the read. The `Richtext` component takes both formats. See [HTML or JSON](/docs/core/content-modeling/fields/rich-text#html-or-json).

### Translate the short texts of your site

Editors can now translate the short texts in your templates, such as "Send" or "Read more". You list the texts in `tenon.config.ts`, in groups:

```ts [tenon.config.ts]
export default defineCms({
  // ...
  localization: {
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    translations: {
      comments: {
        label: "Comments",
        strings: {
          send: { en: "Send", de: "Senden" },
        },
      },
    },
  },
});
```

The new **Translations** page in the admin shows how many texts each language is missing. Editors filter by **Missing** or **Changed**, type the translation next to the English text and publish all languages at once.

:themed-image{light="/images/blog/tenon-0-33-translations-light.webp" dark="/images/blog/tenon-0-33-translations-dark.webp" alt="The Translations page with the German texts in two groups: two texts are missing, one is changed, and each field sits next to its English text"}

In your templates, you read the texts with `getGlobal()`. Until someone translates a text, visitors see it in the default language:

```ts
const texts = await cms.getGlobal("translations", { locale: "fr" });
texts.comments.send; // "Send"
```

The strings preset still works. See [Translate Interface Texts](/docs/guide/recipes/translate-interface-texts).

### Load the main image first

`Blocks` now finds the first image of at least 50,000 pixels in the first block of a page and gives it `loading="eager"` and `fetchpriority="high"`. All other images stay lazy. Your block components need no change if they use `Image` or `Picture`.

`Blocks` does not know your layout, so it can pick the wrong image. To override it, set `loading` or `fetchpriority` on the image yourself. See [Main image](/docs/core/building-your-site/components#main-image).

### Choose where Cloudflare stores your content

On Cloudflare, the CMS and its database run in one Durable Object. You can now keep that object inside the European Union or the United States:

```ts [tenon.config.ts]
export default defineCms({
  database: durableObject({ jurisdiction: "eu" }),
  // Your other options…
});
```

For other regions, use `locationHint` to ask Cloudflare for a place nearby when it creates the object.

::warning
Each jurisdiction holds its own object. If you change `jurisdiction` on a deployed site, the site reads a new and empty CMS. To keep the content, follow [Move the CMS object of a deployed site](/docs/guide/deployment/cloudflare#move-the-cms-object-of-a-deployed-site).
::

If your own code calls `env.CMS.getByName("cms")`, replace the call with `cmsObjectStub(env.CMS, cms)` before you set one of the options. See [Choose where the CMS object runs](/docs/guide/deployment/cloudflare#choose-where-the-cms-object-runs).

### Use the admin in Canadian French

The admin now speaks Canadian French, next to English and German. Pick **Français du Canada** under **Language** in the user menu. Without a choice, the admin follows the browser. Thank you, [Dana (VIZOU)](https://vizou.com), for the translation!

Your own labels can have a French text too:

```ts
label: { en: "Posts", de: "Beiträge", "fr-CA": "Articles" },
```

See [Languages](/docs/core/customization/admin#languages).

---

## Performance improvements

- **Media stays in the browser.** Browsers keep public media files for a day, and a CDN keeps them for an hour. Each URL that Tenon serves ends with a version, so a replaced file shows with the next read of the page. See [Who serves the files](/docs/guide/databases-and-storage/media-storage#who-serves-the-files).
- **Media at the edge.** On Cloudflare with a custom domain, Tenon keeps public files up to 20 MB in the data center's cache for an hour. A repeated request no longer reaches the CMS object or R2. See [Keep media at the edge](/docs/guide/deployment/cloudflare#keep-media-at-the-edge).
- **No editor code for visitors.** The admin bar and the live preview load only for signed-in editors. In Nuxt, each page used to prefetch about 106 KB (gzip) of that code.
- **A smaller server on Cloudflare.** The server bundle of the Nuxt starter shrinks from 5.9 MB to 2.7 MB.
- **Faster starts.** On an up-to-date database, Tenon starts with two reads and no write. If you remove a table or column of better-auth by hand, run `DELETE FROM cms_meta WHERE key = 'migrations'`, and the next start creates it again, without its data. See [Databases](/docs/guide/databases-and-storage/databases).
- **Fewer queries.** Tenon loads the translated versions of a document in one query for all languages. On Postgres, it also loads the relations of a read in parallel, so your `afterRead` hooks of different fields can overlap.

---

## Bug fixes

- **Nuxt with Nuxt UI.** In the dev server, a page with rich text crashed in the browser with `Can not convert … to a Fragment`. Nuxt UI and Tenon now share one copy of the editor's packages. Thank you, [Max (@maxdzin)](https://github.com/maxdzin), for reporting it in [#54](https://github.com/SuddenDev/TenonCMS/issues/54).
- **Parent pages in a localized collection.** The list of parent pages showed the pages of the default language. It now holds only the pages with a version in the language you edit. See [Slug](/docs/core/content-modeling/fields/slug). Thank you, [Max (@maxdzin)](https://github.com/maxdzin), for reporting this one too, in [#52](https://github.com/SuddenDev/TenonCMS/issues/52).
- **Titles in relation fields.** In a localized collection, relation fields showed document titles in the default language. They now show them in the language you edit.
- **Invalid API keys.** A page that got an invalid API key answered `500`. It now answers `401`. In an existing TanStack Start app, you MUST set the status yourself. See [Read content](/docs/guide/frameworks/tanstack-start#read-content).
- **Two servers on one libSQL file.** When two servers started together, one could answer `500` until a restart. They now wait for each other.
- **Several instances on one Postgres database.** Instances that started together could drop localized values from drafts while they updated the database. One instance now does the update, and the others wait.
- **Type checks.** `nuxt typecheck` could run out of memory, and `declaration: true` failed with TS7056. The types of `defineCms()` and `useTenon()` now have names, so both work.

---

## API updates

- **Shared reads.** When the header, the footer and the head tags of a page all read the same global, Tenon now sends that read once. This works in Nuxt during server rendering, in Astro on Cloudflare and with `createRequestClient()` on a headless site. `createClient()` has the option `shareReads`, which is off by default. See [Read shared content once](/docs/core/working-with-content/reading#read-shared-content-once).
- **A client that only reads.** `createReadClient()` from `tenoncms/client` takes the options of `createClient()` and leaves the code for writes, uploads and sign-in out of the browser. See [Client](/docs/core/reference/api/client#createreadclientoptions).
- **Publish a global in all languages.** `publishGlobal(name, { all: true })` publishes the drafts of every language in one step. If one draft fails, none goes live. See [Globals](/docs/core/reference/api/local-api#globals).
- **Find missing translations.** `getStoredTranslations()` returns the defaults and the saved interface texts of each language. A text that has neither is missing. See [Interface texts](/docs/core/reference/api/local-api#interface-texts).
- **`Cache-Control` on every `GET`.** Tenon now sends the header with each `GET`, so a browser or a CDN does not pick a lifetime on its own. With the `cache` option, Tenon also sends an `ETag` with public content reads and answers `304` when nothing changed. See [Cache-Control of reads](/docs/core/reference/api/http-routes#cache-control-of-reads).

---

## Breaking changes

### Rich text is HTML

A read returns a rich text field as an HTML string, not as Tiptap JSON. This affects code that walks the JSON, changes and saves it, or passes it to an editor of its own. Code that only passes the field to `Richtext` needs no change. The database still stores the JSON, and writes still take only JSON.

To update without a change to your code, keep the JSON for all reads:

```ts [tenon.config.ts]
export default defineCms({
  // ...
  richtext: { output: "json" },
});
```

To move to HTML, run the type check of your project and fix the places it reports. Search by hand for the three cases it misses:

- Code that tells plain text and rich text apart with `typeof value === "string"`. Rich text is now a string too, so visitors see the HTML tags.
- JavaScript files that use the JSON.
- Calls to the HTTP API without the client. They MUST add `?richtext=json` to get the JSON.

See [Migrate rich text to HTML](/docs/guide/recipes/migrate-rich-text-to-html).

### Rendered HTML is private by default

Tenon now sends `Cache-Control: private` with rendered HTML that has no such header, also when the `cache` option is off. This keeps the HTML of an editor out of a shared cache. In TanStack Start, it applies only with the server entry of the cache.

If a CDN or a proxy caches your pages, you MUST set a header with `public` on each route it may keep, for example `public, s-maxage=300`. See [Let a CDN keep the HTML](/docs/core/building-your-site/cache#let-a-cdn-keep-the-html).

### The `translations` setting has a new name

On a localized site, the admin has switches that set whether the lists of a collection keep the same structure in every language. They moved from **Settings** to **Translations > Content structure**, and Tenon keeps your saved choices.

- If your config has `settings: { translations: false }`, you MUST rename the option to `contentStructure`. With the old name, Tenon stops at startup and names the new one.
- If your code reads these switches with `getGlobal("translations")`, you MUST read `tenon:structure` instead.
- If you wrote a plugin named `translations`, you MUST rename it. Tenon now uses this name for a route.

See [Settings](/docs/core/reference/configuration#settings).

## Upgrade

Make a full backup first. This release adds a database migration, so 0.32 does not start on the upgraded database. To go back, you need that backup. See [Roll back](/docs/core/operations/upgrades-and-schema-changes#roll-back).

```sh
npx tenon backup
npx tenon upgrade
```

After the upgrade, make a new full backup. A full backup from 0.32 does not restore on 0.33. Content archives work on both versions.

For the full list of changes, see the [GitHub release](https://github.com/SuddenDev/TenonCMS/releases/tag/v0.33.0).
