---
title: "Tenon 0.30: Cloudflare for every framework"
description: Nuxt, TanStack Start and standalone projects now run on Cloudflare Workers. The admin fits a phone, and the CLI prints why a request failed.
date: 2026-12-01
category: Releases
image: /images/tenon-live_preview_example.jpg
authors:
  - name: Dominik Tampe
    to: https://dtampe.com
    target: _blank
    avatar:
      src: https://github.com/SuddenDev.png
      alt: Dominik Tampe
---

With Tenon 0.30, you can deploy Nuxt, TanStack Start and standalone projects to Cloudflare Workers, as you could with Astro before. Editors can now use the admin on a phone. This release has no breaking changes.

## New features

### Deploy Nuxt, TanStack Start and standalone projects to Cloudflare

Nuxt, TanStack Start and standalone projects now run on Cloudflare Workers, like Astro. The CMS runs in a Durable Object next to your site and keeps its content in the object's SQLite database. You set up no database server.

To start a new project on Cloudflare, run the wizard and pick the target **Cloudflare**:

```sh
npm create tenoncms@latest
```

The wizard names the Worker after the project folder and the media bucket `<name>-media`. Two sites on one account then stay apart. To add Tenon to a site you already have, follow the [Cloudflare guide](/docs/guide/deployment/cloudflare).

### Use the admin on a phone

The admin now fits small screens, down to a phone. It shows one pane at a time: the menu, the list of a collection or the open document.

:themed-image{light="/images/blog/tenon-0-30-admin-phone-light.webp" dark="/images/blog/tenon-0-30-admin-phone-dark.webp" alt="The admin on two phone screens: the list of posts, and an open post with its title, its slug and the Publish button"}

### Open the page of a document with Preview

A document with a page has a new **Preview** button next to **Visual Editor**. Click it to save your changes and open the page in a new tab. Signed-in editors see drafts there.

The visual editor needs room for the page and the form, so a screen narrower than 640 px shows only **Preview**. See [Live preview](/docs/core/building-your-site/live-preview#open-the-page-of-a-document).

## Improvements

- **`--verbose` for the `tenon` CLI.** Run a failing command again with `--verbose`. The CLI prints each HTTP request with its status, the body of a failed answer and the full error. Headers and query strings stay out of the log, so keys and sessions do not show up. See the [CLI overview](/docs/cli/overview#options-for-every-command).

## Bug fixes

- The CSRF check refused `publish()` and `delete()` from a server-side client, and part uploads from the CLI. Both now pass. A refused check answers with a message instead of an empty one.
- On Cloudflare, a restore with more than a few documents failed with "too many SQL variables". An import now fits into the 100 parameters that a Durable Object takes per query.
- Variants of an image above the input limit of the image provider answered with status 500. Tenon now serves the original file.
- Abandoned uploads kept their parts in storage until the next upload. The job clock now removes them on each tick.
- A one-line hook that queued a job returned the job, and the job replaced the document. Tenon now ignores a hook result of the wrong shape.
- A menu of the admin bar logged an `aria-hidden` error when it opened. The menus now open without hiding the page.
- A click on a list row opened the document only on some parts of the row. The whole row now opens it.
- Tabs in the admin scrolled over their border. They now scroll inside it.

## Upgrade

```sh
npx tenon upgrade
```

For the full list of changes, see the [GitHub release](https://github.com/SuddenDev/TenonCMS/releases/tag/v0.30.0).
