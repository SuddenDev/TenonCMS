---
title: "Tenon 0.32: Introducing MCP for your AI agents"
description: You now can use an AI agent to read and write your content through MCP tools, as a user who approved it.
date: 2026-12-09
category: Releases
image: /images/backgrounds/magicpattern-psHs4D43Jyw-unsplash.jpg
authors:
  - name: Dominik Tampe
    to: https://dtampe.com
    target: _blank
    avatar:
      src: https://github.com/SuddenDev.png
      alt: Dominik Tampe
---

With Tenon 0.32, you now have the ability to connect an AI agent that reads and writes the content of your site. Coding agents like Claude Code and Codex connect, and so do chat apps like ChatGPT and Claude.ai. The agent acts as a user who approved it, so validation, hooks and that user's access rules apply. Your site also serves `/llms.txt` and a restore no longer stops at the content of collections you removed.

This release has no breaking changes.

## New features

### Let an AI agent edit your content

The site now serves MCP tools at `/_tenon/mcp`. MCP (Model Context Protocol) is the protocol agents use to call outside tools. With the tools, an agent reads the schema, reads and writes documents and globals, publishes, schedules and uploads files.

The tools are off until the config sets `mcp` and is fully optional:

```ts [tenon.config.ts]
export default defineCms({
  // ...
  mcp: true,
});
```

An agent connects in one of three ways. Each acts as one user of the site:

| Way              | How the agent signs in                                             | Use it for                                                                |
| ---------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| By URL           | You enter the URL in the agent, sign in in the browser and approve | ChatGPT, Claude.ai and coding agents that support OAuth, like Claude Code |
| With a token     | You create a token in the admin and give it to the agent           | An agent without a browser, like one in CI or in the cloud                |
| With `tenon mcp` | The CLI signs in with `tenon login` and runs next to the agent     | A coding agent that uploads files from your project folder                |

To connect Claude Code by URL, add the site's address followed by `/_tenon/mcp`:

```bash
claude mcp add --transport http tenon https://example.com/_tenon/mcp
```

Then run `claude mcp login tenon`. The agent opens the page **Connect an agent** in your browser. It names the agent, the host it returns to, your email and your role. Select **Approve**. The agent's access lasts one hour and renews by itself for up to 30 days of no use.

- **The agent has the rights of its user.** A write the user may not do is refused and changes nothing. To give an agent fewer rights, approve it as a user with fewer rights, like an editor.
- **Writes publish at once.** With `draft: true`, a write saves a draft instead. On a deployed site, ask the agent to save drafts, and publish them in the admin after a review.
- **A token works on `/_tenon/mcp` only.** You create it under **Account settings → Agents**, with a lifetime of 30, 90 or 365 days. Every other route answers it with `403`, so a leaked token cannot manage users, API keys or backups.
- **An API key cannot use the tools.** The endpoint answers it with `403`. A key is for scripts and has no user.
- **You disconnect an agent in the admin.** **Account settings → Agents** lists the agents you approved and your tokens. An admin sees and stops those of every user.
- **The schema stays code.** The agent changes collections and fields in `tenon.config.ts`, as it changes any other file.

By URL, the site MUST run on the dev server at `http://localhost`, or on a fixed `https` URL: set `site.url` or `auth.baseURL`. A chat app reaches only a site on the internet, not the dev server on your machine. On TanStack Start, the sign-in by URL also needs a route file for `/.well-known/`:

```ts [src/routes/[.]well-known.$.ts]
import { createFileRoute } from "@tanstack/react-router";
import cms from "../../tenon.config";

export const Route = createFileRoute("/.well-known/$")({
  server: { handlers: { GET: ({ request }) => cms.fetch(request) } },
});
```

See [AI agents](/docs/core/working-with-content/ai-agents). For every tool, its inputs and its errors, see [MCP tools](/docs/core/reference/api/mcp-tools).

### Upload files with an agent

An agent uploads a file to the media library in one of three ways:

| Tool                                  | Where the file is                     | Needs                                       |
| ------------------------------------- | ------------------------------------- | ------------------------------------------- |
| `upload_media`                        | In the folder `tenon mcp` runs in     | `tenon mcp`                                 |
| `create_upload` and `complete_upload` | In any folder the agent's shell reads | A shell with `curl`. Works with a token too |
| `upload_from_url`                     | On the web, or in a ChatGPT chat      | Nothing on the agent's side                 |

With `upload_from_url`, the site fetches the file itself, under fixed rules: only `https`, only a public host, three redirects at most and 30 seconds at most. See [Upload files](/docs/core/working-with-content/ai-agents#upload-files).

### Limit the tools by role

With `mcp: true`, every role can use every tool. `mcp.roles` names the tools each role gets instead:

```ts [tenon.config.ts]
export default defineCms({
  // ...
  roles: { author: { label: "Author" } },
  mcp: {
    roles: {
      admin: true,
      editor: ["find_documents", "get_document", "update_document"],
      author: false,
    },
  },
});
```

`true` gives every tool, and a list gives those tools and `get_schema`. A role with `false`, an empty list or no entry gets no tool: `/_tenon/mcp` answers it with `403`, and the admin hides the **Agents** tab. A list only takes tools away. A tool still runs under the user's access rules. See [Limit the tools by role](/docs/core/working-with-content/ai-agents#limit-the-tools-by-role).

### Connect a coding agent with `tenon mcp`

`tenon mcp` is a new command that runs next to a coding agent, like Claude Code, Codex, Gemini CLI or VS Code. It sends each tool call to the running site with the session of `tenon login`. It adds one tool of its own: `upload_media` reads a file from your project folder and uploads it.

```sh
npx tenon login http://localhost:4321
```

```json [.mcp.json]
{
  "mcpServers": {
    "tenon": {
      "command": "npx",
      "args": ["tenon", "mcp", "--url", "http://localhost:4321"]
    }
  }
}
```

`create-tenoncms` has a new question: **Let AI agents edit content (MCP)?** The default is yes. The new project then gets `mcp: true` in its config and this `.mcp.json`. Pass `--no-mcp` to leave both out. See [`tenon mcp`](/docs/cli/mcp) and [`create-tenoncms`](/docs/cli/create-tenoncms#ai-agents).

### A map of your site for AI tools

Tenon now serves `/llms.txt`, in the format of [llmstxt.org](https://llmstxt.org). It lists the pages of the sitemap, one section per collection:

```md [llms.txt]
# Acme

> Tools for builders

## Posts

- [Hello world](https://example.com/posts/hello-world): The first post.
```

Astro and Nuxt serve the file after the upgrade, without any config. On TanStack Start, add one route file:

```ts [src/routes/llms[.]txt.ts]
import { createFileRoute } from "@tanstack/react-router";
import cms from "../../tenon.config";

export const Route = createFileRoute("/llms.txt")({
  server: { handlers: { GET: ({ request }) => cms.fetch(request) } },
});
```

- The title and the tagline come from the `general` settings.
- A collection with `sitemap: false` is left out of `llms.txt` too.
- While **Hide from search engines** is on, the file lists no pages.
- `llms.content` in the config changes what the file holds. `llms: false` turns it off.
- A route of your own for `/llms.txt`, like `public/llms.txt`, replaces the built-in one.

See [Sitemap and robots.txt](/docs/core/building-your-site/pages-and-seo#sitemap-and-robotstxt) and the recipe [Modify llms.txt](/docs/guide/recipes/modify-llms-txt).

### Restore without the content of removed collections

The content of a collection or global that you remove from your schema stays in the database, and a backup holds it. Until now, a restore of that backup into your current schema stopped. It now asks first:

- `tenon restore` lists the collections and globals under **Would skip**, and asks whether to go on without their content. The default is no. With `--yes` or without a terminal, pass `--skip-unknown`.
- The admin names them in the question before the import, and leaves their content out.
- In code, pass `skipUnknown`: `cms.import(archive, { mode, skipUnknown: true })`. Without it, the import fails as before.

To delete that content from the database, so that later backups do not hold it, run the new `tenon prune`:

```sh
npx tenon prune --dry-run
npx tenon prune
```

The CLI lists each removed collection and global with its number of rows, and asks before it deletes them. `--url` prunes a deployed site.

::caution
A prune cannot be undone, and it runs no hooks. It compares the database with the config that runs it, so use the config of your current deploy.
::

See [Content of removed collections and globals](/docs/core/operations/backup-and-restore#content-of-removed-collections-and-globals) and [`tenon prune`](/docs/cli/backup#tenon-prune).

### Regenerate image variants on a deployed site

`tenon media regenerate` now takes `--url`. The site then does the work, with its own image provider and storage:

```sh
npx tenon login https://example.com
npx tenon media regenerate --url https://example.com
```

Use it for a deployed site, and for a site on Cloudflare, whose config cannot load in the CLI. The CLI sends one request per file, so no request runs long on a host with a time limit. A run that stops halfway is safe to start again. See [On a running site](/docs/cli/media#on-a-running-site).

## API updates

- **`prune()`.** `cms.prune()` deletes the content of removed collections and globals and returns the rows per collection and global, like `{ "global:mainMenu": 2 }`. With `{ dryRun: true }`, it deletes nothing. The client has `client.prune()`, and the HTTP route is `POST /_tenon/prune`. An API key needs `update` on **Backup**, or `read` for a dry run.
- **`import()`.** `cms.import(archive, { dryRun: true })` now also returns `unknown`: the collections and globals of the archive that the schema does not have.
- **Agent tools for schedules.** `schedule_document` and `schedule_global` plan a publish or an unpublish. The time needs its offset, like `2027-01-01T09:00:00+01:00`. An agent cannot cancel a schedule. See [Schedule inputs](/docs/core/reference/api/mcp-tools#schedule-inputs).
- **Permalinks for agents.** The document reads, `create_document`, `update_document` and `publish_document` return the document's `permalink`, so the agent can name the address of the page.
- **Agents in the client.** The client has `agentTokens.list()`, `create()` and `revoke()`, and `connectedAgents.list()` and `revoke()`. See [Client](/docs/core/reference/api/client).

## Improvements

- **Links in rich text.** The link dialog of a rich text field now works like a link field: type to search pages, or paste a URL. A link to a document can have a suffix, a query or an anchor like `#pricing` or `?ref=hero`, and a read adds it to `href`. If your headless site runs another `tenoncms` version than its CMS, update the site first: older rich text components reject a link with a suffix. See [Links and images](/docs/core/content-modeling/fields/rich-text#links-and-images).
- **SEO descriptions from the page text.** For a collection without a description template, **Auto-generate** in the SEO tab now writes the description from the start of the page's text: the paragraphs of rich text fields and text areas, also inside blocks, cut to 160 characters. Before, it copied the site's default description, the same on every page. See [What editors see](/docs/core/building-your-site/pages-and-seo#what-editors-see).
- **The rich text toolbar stays in view.** The toolbar of a rich text field stays in view while you scroll through a long text.
- **The version in the admin.** The content pane shows the `tenoncms` version and the commit of its build at the bottom.
- **The admin bar.** Without a logo of your own, the admin bar now shows the Tenon icon instead of a box.

## Bug fixes

- **`srcset` of a narrow image.** A `srcset` left out every width that the image did not reach, and never added the image's own width. A 1000 px image with the default sizes got only `320w, 640w`, and looked blurry on a 2x screen. The last entry is now the image at its own width: `320w, 640w, 1000w`. See [Responsive images](/docs/core/content-modeling/media#responsive-images).
- **Types of `imageAttrs()`.** `imageAttrs()` and `pictureAttrs()` typed `loading` and `decoding` as `string`, so their result failed the typecheck on an `<img>` in Vue and React. They now have the values an `<img>` takes.
- **Block images in the page examples.** The page examples in the docs read a page with `populate: { seo: { image: true } }`. A `populate` object replaces the default, so every image, relation and link inside the blocks came back as an id. The examples now read without `populate`, which also loads the share image. If your page route has that line, remove it. See [Render pages](/docs/core/building-your-site/pages-and-seo#render-pages).

## Upgrade

```sh
npx tenon upgrade
```

For the full list of changes, see the [GitHub release](https://github.com/SuddenDev/TenonCMS/releases/tag/v0.32.0).
