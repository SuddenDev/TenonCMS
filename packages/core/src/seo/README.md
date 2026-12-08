# seo

`/sitemap.xml`, `/robots.txt` and `/llms.txt`, served by `cms.fetch` at the site root, outside `API_BASE`. User docs: [Pages and SEO](../../../../docs/content/docs/1.core/4.building-your-site/1.pages-and-seo.md#sitemap-and-robotstxt).

## Follow a sitemap request

`endpoints/routes.ts` → `sitemap-entries.ts` → `page-documents.ts` → `sitemapXml()` (`helpers/sitemap-xml.ts`)

`seoRoutes()` mounts a route only while its option is not `false`. `sitemapEntries()` reads as a visitor (`user: null`, published, access rules on). `pageDocuments()` owns which documents are pages, for the sitemap and `llms.txt`: each collection with a `permalink` and without `sitemap: false` is read once with `permalink: true` and `populate: false`, without the documents with `seo.noindex`. A collection whose read rule denies visitors adds nothing. The sitemap reads with `alternates: true`. A document with alternates gives one entry per locale; otherwise its `permalink` is the entry. Then the host's `sitemap.entries` runs, then URLs become absolute against `site.url` (`core.site.url`), else the request's origin. `cms.sitemap()` has no request, so without `site.url` its URLs stay as given.

`isSiteNoindex()` (`site.ts`) reads the `seo` settings with access rules off, because they configure the site.

`llmsText()` (`llms.ts`) builds `/llms.txt` in the format of llmstxt.org. `generalSettings()` gives the `#` title and the `>` tagline, read with access rules off like the `seo` settings; without a title, the host of `site.url` or the request. Each collection of `pageDocuments()` in the default locale is a `##` section with its `collection` name, under its label, else its capitalized name, and each document with a `permalink` a link: its text is the field of `linkTitleKey()`, its note the description of `seoMeta()` without the site's `seo` settings, so the site's default description does not repeat on every line. No pages while the site is `noindex`. The host's `llms.content` runs last. It filters sections by `collection`, which a label change does not break. Then `llmsTxt()` leaves out sections without links, makes URLs absolute and escapes Markdown characters in link text and URLs.

`robotsText()` builds the default groups (everything but `/_tenon/`, media allowed; or `Disallow: /` while the site is `noindex`), runs the host's `robots.rules`, and adds the `Sitemap:` line while the sitemap is on.

The adapters mount these paths through `integrations/admin/seo-routes.ts`, which skips a path the host serves itself.

## Files

| Path                  | Responsibility                                                                     |
| --------------------- | ---------------------------------------------------------------------------------- |
| `config/types.ts`     | `SitemapOptions`, `RobotsOptions` and `LlmsOptions`, the options of `defineCms()`. |
| `page-documents.ts`   | `pageDocuments()`: the published, indexable documents with a page, by collection.  |
| `sitemap-entries.ts`  | `sitemapEntries()`: the entries of `/sitemap.xml` and of `cms.sitemap()`.          |
| `robots.ts`           | `robotsText()`: the body of `/robots.txt`.                                         |
| `llms.ts`             | `llmsText()`: the body of `/llms.txt`.                                             |
| `site.ts`             | `isSiteNoindex()` and `generalSettings()`.                                         |
| `endpoints/routes.ts` | `seoRoutes()`: the three routes. `createApp()` mounts them before the API.         |

The renderers `sitemapXml()` and `robotsTxt()` live in `helpers/`, so they run anywhere.
