# Blog on the docs site

Status: built on `feat/docs-blog`, not committed. [What changed while building](#what-changed-while-building) lists the differences to this plan.

## Goal

tenoncms.com gets a blog at `/blog`. It holds hand-written release notes and, later, comparison pieces such as "Tenon vs Payload". The landing page shows the latest three posts.

## Decisions

| Topic         | Decision                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------- |
| Release notes | Hand-written, one post per notable release. Each links to its GitHub release.             |
| Cover image   | Required on every post. The build fails without one.                                      |
| First posts   | Three release posts: 0.29, 0.30 and 0.31, drafted from the GitHub release notes.          |
| Extras        | Author on cards and posts, table of contents on posts, RSS feed.                          |
| Left out      | Posts in the site search, pagination, tags, previous/next links, auto-import of releases. |
| Branch        | `feat/docs-blog`, started from `feat/agent-tools-mcp` (PR #44).                           |

The branch starts from `feat/agent-tools-mcp` because that branch changes the landing page and the footer, which the blog also touches. After PR #44 is merged, the blog branch is rebased onto `main`.

## No new packages

Docus is Nuxt Content and Nuxt UI. Both already have what the blog needs:

- Nuxt Content merges the collections of every layer. A `content.config.ts` in `docs/` adds a `blog` collection next to the `docs` collection of Docus.
- Nuxt UI ships `UBlogPosts` and `UBlogPost` (the card grid of both reference designs), `UTabs` and `UContentToc`.

`docs/content.config.ts` imports from `@nuxt/content`. Today only Docus depends on it, so `docs/package.json` MAY need it as a direct dependency. It is the version that is already installed.

## Content

Posts live in `docs/content/blog/<slug>.md`. The file name is the URL: `tenon-0-31.md` is served at `/blog/tenon-0-31`. A file name MUST NOT contain a dot before the extension.

```yaml
---
title: "Tenon 0.31: table view, filters and bulk actions"
description: One or two sentences. Cards, the feed and search engines show them.
date: 2026-12-06
category: Releases
image: /images/blog/tenon-0-31.webp
authors:
  - name: Dominik Tampe
    to: https://dtampe.com
    avatar:
      src: https://github.com/SuddenDev.png
---
```

- `category` is free text. It is the badge on a card and a filter tab on `/blog`. The two planned values are `Releases` and `Comparisons`.
- `image` is a file in `docs/public/images/blog/`, 16:9 and 1600 px wide or more. Cards crop it to 16:9.
- The body is normal docs markdown. Every Docus component works: code groups, notes, themed images.

### Required fields

Nuxt Content uses the collection schema for types and columns. It does not reject a file with a missing field. So the local module `docs/modules/blog-frontmatter.ts` reads the posts before the build starts and throws when one has no `title`, `description`, `date`, `category`, `image` or `authors`. The error names the file and the field.

A `content:file:afterParse` hook cannot do this: Nuxt Content catches an error in the hook, logs a warning and leaves the file out.

## Pages

### `/blog` (`docs/app/pages/blog/index.vue`)

Like the first reference design:

- Title "Blog" and one line of description.
- Filter tabs on the left: "All", then one tab per category that has posts. The tabs filter in the browser. They are hidden while only one category exists.
- No search icon and no sort icon. Posts are sorted newest first.
- A grid of cards: three columns on desktop, two on tablet, one on mobile.
- A card shows the cover, the title, the description, then author and date.

All posts are on one page. Pagination comes when the list is long, at about 30 posts.

### `/blog/<slug>` (`docs/app/pages/blog/[slug].vue`)

Like the post page of the blog starter:

```
← All posts

Title

[ cover image, 16:9 ]
─────────────────────────────────────
6 Dec 2026 · Releases · author            On this page
                                           · Heading
Body text, at most 80ch wide.              · Heading
```

- The text column is `max-w-[80ch]` and centered in the page frame.
- The table of contents sits in the right gutter on desktop and stays in view while scrolling. On small screens it is the collapsible bar that `UContentToc` provides.
- Large title, date in the mono font, and body text of 17 to 18 px, as in the starter.
- No left sidebar, no edit link, no previous/next links.
- An unknown slug returns the 404 page.

Both pages use the default layout, so they get the header, the page frame and the footer. The routes are more specific than the catch-all route of Docus, so they win.

### SEO

- `useSeo()` from Docus sets title, description, canonical URL and, on a post, the publish date.
- The OG image reuses `OgImage/Docs.takumi.vue` with the headline "Blog".
- Both pages link the RSS feed in the head.

## Landing page

A new section `docs/app/components/landing/LatestPosts.vue`, like the second reference design:

- A header row: "Latest updates" on the left, an "All posts" button on the right.
- The three newest posts. A card shows the cover, the category badge, the date and the title.
- It is the last section of the page, after the "Free and open source" cards.
- It renders nothing when there are no posts.

## Navigation

- Header: a "Blog" link after Docs, Guide and CLI (`AppHeaderLeft.vue`), and in the mobile menu (`AppHeaderBody.vue`).
- Footer: "Blog" in the Project column (`AppFooter.vue`). "Releases" keeps pointing to GitHub.

## Feeds

- **RSS**: `docs/server/routes/blog/rss.xml.ts` builds an RSS 2.0 document from the collection: title, link, date and description per post. No feed package. The route is added to `nitro.prerender.routes`, because the site is static.
- **Sitemap**: Docus only lists the `docs` collection and ignores prerendered routes. A second source, `docs/server/api/__sitemap__/blog.ts`, returns `/blog` and every post. It is added to `sitemap.sources`.
- **llms.txt**: check the built file. If the posts are missing, add a `Blog` section with `contentCollection: "blog"` to the `llms` config.

## First posts

| File            | Title (draft)                                       | Date       | Cover (placeholder)                      |
| --------------- | --------------------------------------------------- | ---------- | ---------------------------------------- |
| `tenon-0-29.md` | Tenon 0.29: a website starter and a Next.js example | 2026-11-29 | `/images/starters/website-light.webp`    |
| `tenon-0-30.md` | Tenon 0.30: Cloudflare for every framework          | 2026-12-01 | `/images/tenon-live_preview_example.jpg` |
| `tenon-0-31.md` | Tenon 0.31: table view, filters and bulk actions    | 2026-12-06 | `/images/admin-table-view-light.webp`    |

Each post has: what is new (three to five highlights, each with a link to its docs page), the breaking changes with what to do, and a link to the full GitHub release. The covers reuse screenshots that are already in `docs/public/images/`. Real covers can replace them at any time.

## Files

New:

- `docs/content.config.ts`
- `docs/content/blog/tenon-0-29.md`, `tenon-0-30.md`, `tenon-0-31.md`
- `docs/app/pages/blog/index.vue`
- `docs/app/pages/blog/[slug].vue`
- `docs/app/components/landing/LatestPosts.vue`
- `docs/server/routes/blog/rss.xml.ts`
- `docs/server/api/__sitemap__/blog.ts`

Changed:

- `docs/nuxt.config.ts`: the prerender route, the sitemap source.
- `docs/modules/blog-frontmatter.ts` (new): the required-fields check.
- `docs/app/app.config.ts`: the look of a blog card.
- `docs/package.json`: `@nuxt/content`.
- `docs/app/pages/index.vue`: the new section.
- `docs/app/components/AppHeaderLeft.vue`, `AppHeaderBody.vue`, `AppFooter.vue`: the links.
- `docs/README.md`: a "Blog" section on how to write a post.
- `AGENTS.md`: one line on where posts live.
- `dev/releasing.md`: one step, "for a notable release, add a post".

## Build order

1. Create the branch.
2. Add the collection, the required-fields hook and the first post. Remove `image` from the post and see `pnpm build:docs` fail for that reason. Put it back.
3. Build the post page.
4. Build the `/blog` page.
5. Build the landing section.
6. Add the header, mobile menu and footer links.
7. Add the RSS feed and the sitemap source. Check `llms.txt`.
8. Write the other two posts.
9. Update `docs/README.md`, `AGENTS.md` and `dev/releasing.md`.
10. Verify.

## Verification

The docs site has no tests and no typecheck script. These checks replace them:

1. `pnpm build:docs` passes. The output holds `/blog`, the three posts and `/blog/rss.xml`. `sitemap.xml` lists all of them.
2. A post without `image` fails the build and the error names the file.
3. In the browser with `pnpm dev:docs`: `/blog`, one post and the landing section, each in light and dark mode and at mobile width. The header, mobile menu and footer links work. The text column of a post is not wider than 80ch.
4. `pnpm lint`, and `oxfmt` on the changed files only.

## What changed while building

- The required-fields check is a local module, not a parse hook. See [Required fields](#required-fields).
- `docs/package.json` lists `@nuxt/content`, because `content.config.ts` and the two server routes import it.
- The outline column is 14rem wide. So the text column is 80ch (820 px) from a 1440 px viewport on, and 704 px below that.
- The posts 0.31 and 0.29 do not repeat their cover screenshot in the text.
- `app/utils/formatPostDate.ts` formats the date for the post page and the cards of `/blog`.
- The shared look of a blog card is in `ui.blogPost` of `app/app.config.ts`.
- `llms.txt` lists the posts without extra config.

## Later

- Comparison posts age fast. When the first one is written, add an `updated` field and show it next to the date.
- Posts in the site search. Docus wires the search to the `docs` collection, so this needs an own `AppSearch` component.
