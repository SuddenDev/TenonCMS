---
title: "Tenon 0.29: a website starter and a Next.js example"
description: Start a project from a small site with pages, blocks, a menu and live preview. A Next.js example reads Tenon over HTTP, and you type a block by its name.
date: 2026-11-29
category: Releases
image: /images/starters/website-light.webp
authors:
  - name: Dominik Tampe
    to: https://dtampe.com
    target: _blank
    avatar:
      src: https://github.com/SuddenDev.png
      alt: Dominik Tampe
---

With Tenon 0.29, you start a new project from a small site that already works. You can also copy a Next.js example that reads the CMS over HTTP.

::warning
This release has one breaking change: `--template minimal` now creates a static page. See [Breaking changes](#breaking-changes).
::

## New features

### Start from a small website

The new `website` starter is a small site that editors build from blocks. Use it to see how pages, blocks, the menu, media, SEO and live preview fit together.

To try it, run the wizard and pick the template **Website**:

```sh
npm create tenoncms@latest
```

The starter seeds a new database with a Home page, an About page, the menu and one photo. The Home page explains each part of the site. See [Starters](/docs/core/getting-started/starters#website).

### Run a headless site with Next.js

Tenon runs inside Vite-based frameworks, and Next.js is not one of them. In the new example, the CMS runs as a standalone project and the Next.js site reads from it over HTTP. Signed-in editors still see drafts, the admin bar and the live preview.

To run it, copy [`examples/headless-nextjs`](https://github.com/SuddenDev/TenonCMS/tree/main/examples/headless-nextjs). The folder installs `tenoncms` from npm, so it works outside the Tenon repository. The recipe [Build a headless site with Next.js](/docs/guide/recipes/build-a-headless-site-with-nextjs) explains each step.

### Type a block by its name

You can now type a block component by the name of its block. You write no type by hand, and a misspelled name is a type error:

```vue [Hero.vue]
<script setup lang="ts">
import type { BlockOf } from "tenoncms/client";

defineProps<{ block: BlockOf<"hero"> }>();
</script>
```

In React, use `BlockProps<"hero">` from `tenoncms/react`. See [Type block components](/docs/core/building-your-site/components#type-block-components).

### Import a file as bytes

Add `?bytes` to an import to get the file as a `Uint8Array`. The adapters and the `tenon` CLI put the file into the server bundle. A seed then reads no file at runtime, so it runs on Cloudflare Workers like on any other host:

```ts [tenon.config.ts]
import archive from "./seed/content.zip?bytes";
```

See [Seed content](/docs/guide/recipes/seed-content).

## Improvements

- **A README for each new project.** `create-tenoncms` writes a `README.md` with the stack, the variables to set and how to start. It also names the files of the starter to change first.
- **A folder inside the R2 bucket.** Set `R2_PREFIX` to keep the files of a site in one folder of the bucket. Several sites can then share one bucket.

## Bug fixes

- An editor who cleared a rich text field saved an empty document. The field now saves `null`, like a cleared text input, so your templates can skip it.
- Two scaffolds at the same time could read a broken template download. `create-tenoncms` now downloads the templates again.
- In the standalone starter, sign-in to the admin failed once `TENON_SITE_URL` pointed to the site. The starter now reads the CMS origin from `TENON_CMS_URL`.
- New npm projects printed peer dependency and install-script warnings. Tenon 0.29.1 installs without them.

## Breaking changes

### `--template minimal` creates a static page

`--template minimal` now creates one static page without collections:

:themed-image{light="/images/starters/minimal-light.webp" dark="/images/starters/minimal-dark.webp" alt="The minimal starter: a welcome page with the site title, a button to the admin and a link to the docs"}

The starter with a `posts` collection is now `--template blog`:

:themed-image{light="/images/starters/blog-light.webp" dark="/images/starters/blog-dark.webp" alt="The blog starter: a welcome page, the number of posts and a list of three posts with their dates"}

A script that runs `create-tenoncms --template minimal` and expects a `posts` collection MUST pass `--template blog` instead. Projects that exist already do not change.

## Upgrade

```sh
npx tenon upgrade
```

For the full list of changes, see the [GitHub release](https://github.com/SuddenDev/TenonCMS/releases/tag/v0.29.0).
