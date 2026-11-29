# Reading and writing content

The local API reads and writes content from server code. The same calls exist over HTTP and in the browser client. Everything is typed from your schema: unknown collections or fields are type errors.

## Read

```ts
await cms.find("posts"); // all, newest first
await cms.find("posts", { where: { category: "news" } }); // equality filters
await cms.find("posts", { limit: 5 }); // the 5 newest
await cms.findOne("posts", { where: { slug: "hello" } });
await cms.findById("posts", id);
await cms.getGlobal("general"); // a default settings global, see Pages and SEO
```

## Public URLs with `permalink`

`permalink: true` adds `permalink` to each document: its public URL from the collection's [`permalink`](./live-preview.md#1-say-where-a-document-lives), in the read's locale and with the locale prefix of `routing`.

```ts
const posts = await cms.find("posts", { permalink: true });
// [{ id: "…", title: "Hello", permalink: "/posts/hello" }, …]
// HTTP: GET /_tenon/collections/posts?permalink=true
```

- It is `null` for a collection without a `permalink`, or when a placeholder has no value.
- `select` keeps it only when it lists it: `select: { title: true, permalink: true }`.
- A template with a relation hop, like `/{category.slug}/{slug}`, costs one read per document.
- `alternates: true` adds the URLs of all locales instead (see [Localization](./localization.md)).

## Pick fields with `select`

Reads return whole documents unless `select` lists the fields you need. `populate` decides which relations are resolved. `select` decides what comes back:

```ts
const page = await cms.findOne("pages", {
  where: { path: "/about/team/person" },
  populate: { parent: { parent: true } },
  select: {
    title: true,
    path: true,
    parent: { title: true, path: true, parent: { title: true, path: true } },
  },
});
// { id, title, path, parent: { id, title, path, parent: { id, title, path } } }
```

| In `select`                  | Result                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| a field `: true`             | the field's value                                                                             |
| a group `: true`             | the whole group                                                                               |
| a group `: { … }`            | only the listed children, by these same rules                                                 |
| a relation or join `: true`  | the value as `populate` leaves it: an id, ids, a document or documents                        |
| a relation or join `: { … }` | the resolved document, or each item of a `many` relation or join, with only the listed fields |
| a field not listed           | left out                                                                                      |

- `find`, `findOne`, `findById` and `getGlobal` accept `select`, in the local API, the client and `useTenon()`. Writes do not.
- `id` always comes back, at every level that holds documents. `createdAt` and `updatedAt` come back only when listed. `select: {}` returns only `id`.
- A join still comes back only when `populate` names it. `private` fields stay hidden without a session; selecting one is not an error.
- Hooks see full documents. `select` runs after `afterRead` and before `afterOperation`.
- A relation field MAY have a `select` of its own. It trims populated documents unless the read selects inside that relation with an object. See [Relations](./relations.md#keep-a-related-document-small).
- Result types contain only the selected fields. An unknown key is a type error, and a 400 over HTTP (`Invalid select: parent.nope`).

Relations are explained in [Relations](./relations.md).

## Update

`update` and `setGlobal` change only the top-level fields they receive. The others keep their stored values. `null` clears a field. A group you send replaces the stored group. This holds for the local API, HTTP `PUT` and the client.

```ts
await cms.update("posts", id, { views: 5 }); // title, body and the rest stay
```

## Over HTTP

Reads work over HTTP without a session, because the site renders that content anyway. Writes and the schema endpoint need a session.

```text
GET /_tenon/collections/posts?slug=hello&limit=1
GET /_tenon/globals/general
```

- Query params are equality filters, and `limit` caps the result.
- `?category=null` matches an empty or missing field, like `null` in `where`. An empty value (`?category=`) adds no filter.
- `populate`, `depth`, `select` and `limit` are reserved, so a field with one of those names cannot be filtered over HTTP.
- `?select=` is a comma-separated list of dot paths: `?populate=parent&select=title,path,parent.title,parent.path`. A path that ends at a group, relation or join means `true`. `seo` and `seo.title` together mean `seo: { title: true }` (the longer path wins).
- An empty object inside `select` or `populate` ends a path. So `select: { parent: {} }` gives `{ id }` in the local API but the whole `parent` over HTTP.

## Browser client

In the browser (admin pages, islands, client components), `tenoncms/client` gives the same methods over HTTP, typed from your schema:

```ts
import { createClient } from "tenoncms/client";

const client = createClient();
await client.find("posts", { where: { featured: true } });
await client.findOne("pages", {
  where: { path },
  populate: { parent: true },
  select: { title: true, parent: { title: true } },
});
await client.update("posts", id, post); // needs a session, so it works in admin pages
await client.getSession(); // the signed-in admin, or null
await client.request("/redirects/lookup", { query: { path } }); // any route under /_tenon, e.g. a plugin's
```

To type your own browser code, `Collections<C>` and `Globals<C>` give the schema as HTTP sends it, with `private` fields optional:

```ts
import type { Collections } from "tenoncms/client";
import type cms from "../tenon.config";

type PostFields = Collections<typeof cms>["posts"]["fields"];
```

The Astro and Nuxt adapters register your `cms` type, so `createClient()` needs no type argument. Without an adapter, add this to `tsconfig.json`:

```jsonc
"compilerOptions": {
  "types": ["tenoncms/register"],
  "paths": { "#tenon/config": ["./tenon.config.ts"] }
}
```

`createClient<typeof otherCms>()` overrides the registered type.

`DocumentOf` and `GlobalOf` type a document as a read with the same options returns it, `populate` and `select` included. They use the registered `cms`; a third type argument overrides it.

```ts
import type { DocumentOf, GlobalOf } from "tenoncms/client";

const options = { where: { path: "/" }, select: { title: true, blocks: true } } as const;
type Page = DocumentOf<"pages", typeof options>;
type Nav = GlobalOf<"navigation">;
```

`BlockOf` types the items of a `blocks` value from such a read, narrowed by `blockType`. It works on any `blocks` value: in a global, a group or another block.

```ts
import type { BlockOf } from "tenoncms/client";

type Block = BlockOf<Page["blocks"]>;
type Hero = BlockOf<Page["blocks"], "hero">;
type Section = BlockOf<Page["blocks"], "section">;
type SectionChild = BlockOf<Section["children"]>;
```

With a block name alone, `BlockOf` finds the block in every `blocks` field of the registered `cms`, read with default options: `BlockOf<"hero">`. A third type argument overrides the `cms`. Block components use it through `BlockProps`, see [Components](./components.md#blocks).

`Image`, `File` and `LinkRead` from `tenoncms` type a populated `image`, `file` and `link` field.

## Reading from another server

A site whose server runs apart from the CMS reads with `createRequestClient()`, one per page request:

```ts
import { createRequestClient } from "tenoncms/client";

const client = createRequestClient(request, { baseUrl: "https://cms.example.com" });
const posts = await client.find("posts");
```

It sends the page request's `cookie` header to the CMS, and nothing else. A signed-in editor with the preview cookie reads drafts; anyone else reads published content as a visitor. The site's server gets those cookies only on two localhost ports, or when the CMS puts them on the shared parent domain with `advanced.crossSubDomainCookies` (see [Live preview](./live-preview.md#2-mark-what-a-field-renders)). Create a new client for each request; never share one between requests.

Writes with a JSON body, like `create()` and `update()`, work the same way. A call without one, like `publish()`, `delete()` or `media.upload()`, answers 403: the CMS's CSRF check wants an `Origin`, and a server sends none. Use a client with an `apiKey` for those.
