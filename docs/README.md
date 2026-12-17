# Tenon docs

The documentation site, built with [Docus](https://docus.dev) (Nuxt Content and Nuxt UI).

```sh
pnpm dev:docs
pnpm build:docs
```

## Structure

Pages live in `content/docs/` and are served under `/docs`. Blog posts live in `content/blog/` and are served under `/blog`, see [Blog](#blog). The landing page is `app/pages/index.vue`.

The three top folders are sections. The header links them, and the sidebar shows the pages of the current one (`navigation.sub` in `app/app.config.ts`).

| Section | Folder    | Holds                                                                |
| ------- | --------- | -------------------------------------------------------------------- |
| Docs    | `1.core`  | What Tenon does, feature by feature, and the reference               |
| Guide   | `2.guide` | Step by step: frameworks, deployment, databases and storage, recipes |
| CLI     | `3.cli`   | `create-tenoncms` and every `tenon` command                          |

- The number prefix sets the order. The sidebar sorts as text, so a folder with more than nine entries needs two digits (`01.`).
- Every folder has a `.navigation.yml` with `title` and `icon: false`. Pages set no icon.
- The reference lists every option, field type, method and route. Other pages teach one task and link to it; they do not repeat its tables.

## Writing rules

- The reader is a developer who adds Tenon to a site. Explain what to do and what happens, not how core does it.
- Present tense, short sentences, simple words. One idea per paragraph.
- Start a page with one sentence on what the reader gets, then the smallest working example.
- Every framework is equal. Code that differs per framework shows all of them, in the order Astro, Nuxt, TanStack Start.
- Each code block has a file name and runs as shown.

## Components

Docus registers the Nuxt UI prose components. A page uses them where they help, not for decoration.

| Need                              | Component                                   |
| --------------------------------- | ------------------------------------------- |
| The same code per framework       | `::code-group{sync="framework"}`            |
| Install commands                  | `::code-group{sync="pm"}`                   |
| Prose that differs per framework  | `::tabs{sync="framework"}`                  |
| A project or package layout       | `::code-tree`                               |
| A setup in order                  | `::steps`                                   |
| Options, props and flags          | `::field-group` with `::field`              |
| A hint, a limit, a data-loss risk | `::note`, `::tip`, `::warning`, `::caution` |
| Links to the next pages           | `::card-group` with `::card`                |
| Long optional detail              | `::accordion`, `::collapsible`              |
| A screenshot in light and dark    | `:themed-image{light dark alt}`             |

`sync` keeps the reader's framework and package manager across pages. It stores the position of the tab, not its label. So every `sync="framework"` group MUST have exactly three tabs, Astro, Nuxt and TanStack Start, in that order. Every `sync="pm"` group MUST have npm, pnpm, yarn and bun.

## Sidebar badges

A page shows a badge in the sidebar with `badge` and `since` under `navigation` in its frontmatter:

```yaml
navigation:
  badge: New
  since: 2026-12-08
```

- `badge` is the text, like `New` or `Updated`.
- `since` is the day of the change. The badge goes 30 days later, in the reader's browser, so it needs no new build and nobody has to remove it.
- A badge without `since` stays, like `Beta`.
- A closed folder shows the badge of its first page that has one.

## Blog

A post is one markdown file in `content/blog/`. The file name is the URL: `tenon-0-31.md` is served at `/blog/tenon-0-31`. The name MUST NOT contain a dot before `.md`.

```yaml
---
title: "Tenon 0.33: Performance improvements for your Tenon site"
description: One or two sentences. Cards, the feed and search engines show them.
date: 2026-12-06
category: Releases
image: /images/blog/tenon-0-31.webp
authors:
  - name: Dominik Tampe
    to: https://dtampe.com
    target: _blank
    avatar:
      src: https://github.com/SuddenDev.png
      alt: Dominik Tampe
---
```

- Every field is required. `modules/blog-frontmatter.ts` stops the build when a post misses one.
- `image` is the cover: a file in `public/images/blog/`, 16:9 and 1600 px wide or more. Cards crop it to 16:9.
- `category` is the badge of a post and its filter tab on `/blog`. Use `Releases` or `Comparisons`. The tabs show when the posts have more than one category.
- The body is docs markdown. Every component of the table above works.
- A release post is for a notable release. It follows the release notes template of the Good Docs MCP (`get_template`: `release-notes`): a summary, then `TL;DR`, `New features`, `API updates`, `Improvements`, `Bug fixes`, `Breaking changes` and `Upgrade` with a link to the GitHub release. Leave out a section without content.
- The title of a release post is a short headline that says what the release means for the reader. It is not a list of features.
- A bug fix says what went wrong, then what happens now.
- An entry for a ticket that another user opened ends with a thank-you. It names the user and links their GitHub profile and the ticket.
- A screenshot in the text is a `:themed-image` with a light and a dark file in `public/images/blog/`.
- An AI assistant writes a post with the `blog-post` skill ([`.agents/skills/blog-post/`](../.agents/skills/blog-post/SKILL.md)): the facts first, then the Good Docs template, then the `stop-slop` skill over the prose.

The landing page shows the three newest posts (`app/components/landing/LatestPosts.vue`). The feed is `/blog/rss.xml`. The sitemap and `llms.txt` list the posts. The site search does not.

## Outline bullets

A page that is not written yet holds its headlines and a few bullets on what belongs there. A bullet that starts with `UI:` names the component for that section. Both go when the page is written.

## Deploy

`pnpm build:docs` writes a static site to `.output/public`. A Cloudflare Worker serves it on tenoncms.com, set up in [`wrangler.jsonc`](wrangler.jsonc). Cloudflare builds the repository on every push to `main`:

| Setting           | Value                                               |
| ----------------- | --------------------------------------------------- |
| Root directory    | `/`                                                 |
| Build command     | `pnpm install --frozen-lockfile && pnpm build:docs` |
| Deploy command    | `pnpm deploy:docs`                                  |
| Build variable    | `NUXT_SITE_URL=https://tenoncms.com`                |
| Build watch paths | `docs/*`                                            |

Without `NUXT_SITE_URL`, the sitemap and the OG images point to `localhost`.

[`public/_redirects`](public/_redirects) sends `/docs` to the first page. Cloudflare serves it as an HTTP redirect, so it only works on the deployed site and in `wrangler dev`, not in `nuxt dev`.

## Docus skill

```sh
npx skills add nuxt-content/docus
```

It teaches an AI assistant the MDC syntax and the Docus components.
