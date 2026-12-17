---
name: blog-post
description: Write a release post or another blog post for the Tenon docs site (docs/content/blog/) - collect the facts from the commits and the docs, structure the post with the Good Docs MCP, then run the stop-slop skill over the prose. Use whenever the user asks for a release post, release notes for the blog, an announcement, a comparison or any new or reworked post under /blog, even when they only say "write up 0.32" or "post about the release".
---

# Blog post

Write a post for `docs/content/blog/` in three passes: facts, structure, prose. Keep the order.

- The Good Docs MCP decides what the post says and where. Its templates and formulas also bring stock phrases ("We've introduced a new feature that allows users to").
- `stop-slop` decides how a sentence reads. It runs last, so it also removes what the template brought in.
- `stop-slop` is written for essays. A release post has rules it does not know. Section 4 lists where the post wins.

Three sources set the rules. When they differ, the earlier one wins:

1. [docs/README.md](../../../docs/README.md): `Blog`, `Writing rules` and `Components`. It has the frontmatter, the sections of a release post and the components.
2. The Good Docs MCP (`docs-mcp-server`): the template and the style guide.
3. The `stop-slop` skill: the prose.

The model for a release post is `docs/content/blog/tenon-0-31.md`. Read it before you write. For the title, the TL;DR and the thanks, see `tenon-0-33.md`.

## 1. Collect the facts

Write nothing until you have a fact list. A post that reads well and says something wrong is the worst outcome.

### Release post

1. Find the range. `git tag --sort=-creatordate | head -3` shows the last tags.
   - A tagged release: `git log <previous tag>..<tag> --oneline --no-merges`.
   - Before the tag: `git log <last tag>..HEAD --oneline --no-merges`.
   - A patch release belongs in the post of its minor version, like 0.29.1 in `tenon-0-29.md`.
2. Read the generated notes: `gh release view <tag>`. They group the commits and mark the breaking ones.
3. For each commit that changes what a user sees (`feat`, `fix`, `perf`, a `!` or a `BREAKING CHANGE:` footer), read the diff and the docs page it changed. A commit subject says what the author did. The post says what the reader can do, so take that from the code and the docs page.
4. Leave out `chore`, `refactor`, `test` and `ci` commits, changes to the docs site itself (`feat(docs)`) and fixes for bugs that never shipped.
5. Find the tickets that other users opened: `gh issue list --state all --limit 100 --json number,title,state,author`. Match them to the changes by content, because not every commit names its ticket. Thank a user only for a ticket that this release solves.
6. Note per change:
   - what the reader can do after the upgrade, in one sentence
   - the exact name of the option, command, method or button
   - limits and numbers ("up to 100 documents", "narrower than 640 px")
   - the docs page and heading to link
   - whether a project that exists breaks, and what its owner has to do
   - the name, login and ticket number of the user who reported it

Every change a user sees ends up in the post or in the "left out" list of your report. The reader MUST be able to decide from the post alone whether to upgrade and what to change.

### Any other post

Before you collect facts, you need the reader, the one thing they should take away and the category. Ask when the request does not say.

Take facts about Tenon from the docs and the code. Take facts about another product from its current docs, link them and write the month you checked. Do not compare from memory: products change, and a wrong claim about a competitor costs more trust than a missing one.

## 2. Structure with the Good Docs MCP

1. Call `get_style_guide` once per session.
2. Call `get_template`:
   - a release post: `release-notes`
   - another post: `search_templates` with the aim of the post. `concept` fits an explainer or a comparison, `tutorial` or `how-to` a walk-through. Good Docs has no blog template, so take the sections that serve the post and drop the rest.
3. Fit the template to the site. `docs/README.md` names the sections of a release post and their order. Leave out a section without content.

If the server is not connected, say so, continue with the sections from `docs/README.md` and do not claim that the post follows the template.

Shapes that the existing posts use:

| Part            | Shape                                                                                                                                                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Title           | `Tenon 0.33: Faster sites and easier translations`: the version, then a short marketing headline that says what the release means for the reader. Never a list of features. It MUST be true.                                                       |
| Summary         | One paragraph without a heading: who gains what, and the kind of release it is. A release of performance work and bug fixes says so. Then a `::warning` that links to `#breaking-changes`, or the sentence "This release has no breaking changes." |
| TL;DR           | `## TL;DR` after the summary and before `New features`: up to five bullets with a bold lead and one to three sentences each.                                                                                                                       |
| Feature         | A `###` heading that names what the reader does. First what they can do now, then the smallest example or a screenshot, then "See [Page](/docs/...#heading)."                                                                                      |
| Improvement     | A bullet with a bold lead and one to three sentences.                                                                                                                                                                                              |
| Bug fix         | What went wrong, in past tense. Then what happens now. Never "Fixed a bug where".                                                                                                                                                                  |
| Thanks          | The last sentence of the entry for a ticket that another user opened: "Thank you, [Name (@login)](https://github.com/login), for reporting it in [#54](https://github.com/SuddenDev/TenonCMS/issues/54)." It applies to features too.              |
| Breaking change | What changed, who it affects and what they have to do. Use MUST for the obligation.                                                                                                                                                                |
| Upgrade         | `npx tenon upgrade` and the link to the GitHub release.                                                                                                                                                                                            |

Put the change with the most effect on the reader first in each section. The docs page stays the source of truth: give the example a reader needs to try the feature, and link the page instead of copying its tables.

A feature of the admin needs a screenshot as `:themed-image` with a light and a dark file. Use an image only when both files exist. Otherwise leave it out and name the missing screenshot in your report.

## 3. Draft

Write the whole post to `docs/content/blog/<slug>.md` before you polish a sentence. A release post is named `tenon-0-32.md`. The name MUST NOT contain a dot before `.md`.

All six frontmatter fields are required, and the build stops without one. `date` is the day the post goes live. Use a category that exists (`Releases`, `Comparisons`). A new category adds a filter tab on `/blog`, so ask first.

## 4. Run stop-slop over the prose

When the draft is complete, invoke the `stop-slop` skill with the Skill tool and read its `references/` files. Then go through the post paragraph by paragraph. Include the `title`, the `description` and the alt texts.

If the skill is not installed, tell the user (`npx skills add hardikpandya/stop-slop`) and report the post as not checked.

Leave these as they are: code blocks and inline code, frontmatter keys, component syntax, link targets, the section headings from step 2, names of buttons and quoted error messages.

Where the post wins:

| stop-slop says                       | In a post                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Every sentence needs a human subject | The product may act: "The admin lists", "The CLI prints", "Tenon now refuses". The rule still holds for abstractions ("the workflow becomes simpler"). |
| Kill all adverbs                     | Cut intensifiers and hedges (`simply`, `really`, `easily`, `seamlessly`). Keep a word that carries a fact: `now`, `only`, `already`, `still`, `again`. |
| Two items beat three                 | A list of facts keeps every item. Never drop or merge a framework, an option or a step for rhythm.                                                     |
| No `every`, `always`, `never`        | Keep one that is literally true and checked ("Every field is required"). RFC 2119 keywords stay.                                                       |
| Density: cut what is cuttable        | Cut words, not facts. A number, a limit, a name and a docs link are content.                                                                           |
| Vary rhythm                          | Short sentences in simple words come first. Let the content vary the length, not decoration.                                                           |
| Present, active statements           | The first half of a bug fix stays in past tense.                                                                                                       |

Release prose has its own tells. Remove them too: "We're excited to", "This release brings", "powerful", "robust", "seamless", "out of the box", "under the hood", "a breeze" and a closing paragraph that looks ahead.

Score the post with the table of `stop-slop`. Below 35 of 50, revise and score again.

Then compare the final text with the fact list of step 1. Every fact MUST still be there with the same name, number and condition. A sentence that reads better and says something else is the main risk of this pass.

## 5. Verify

1. Each `/docs/...#heading` link: find the page under `docs/content/docs/` and the heading in it, for example `grep -rn "^#\+ Pane view and table view" docs/content/docs/`.
2. Each image path exists under `docs/public/`.
3. Each code sample comes from the docs page, a test or the types of the current code.
4. Format the file, and always name it: `pnpm exec oxfmt docs/content/blog/<slug>.md`.
5. Run `pnpm dev:docs` and open `/blog/<slug>` in light and dark. If you cannot open a browser, say that nobody looked at the page.

## 6. Report

Do not commit. Report:

- the file and the range of commits it covers
- the changes left out, each with its reason
- missing screenshots or a missing cover image
- the stop-slop score
- every claim you could not check
