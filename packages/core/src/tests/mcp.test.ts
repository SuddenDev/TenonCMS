import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineCms, type MediaOptions } from "../index.ts";
import { local } from "../media/storage/local/index.ts";
import { agentBase as base, withEditor } from "./agents.ts";
import { png, png300 } from "./fixtures.ts";
import {
  admin,
  localized,
  origin,
  post as postJson,
  relational,
  seed,
  setup,
  tmpDir,
  withAdmin,
  withMedia,
} from "./setup.ts";

// The host `files.example` answers from the test. Every other URL goes to the real `publicFetch()`, which refuses it
// before the network.
const remote = vi.hoisted(() => ({
  answer: (_url: URL): Response | Promise<Response> => new Response(null, { status: 404 }),
  asked: [] as string[],
}));
vi.mock("../auth/public-fetch.ts", async (original) => {
  const { publicFetch } = await original<typeof import("../auth/public-fetch.ts")>();
  return {
    publicFetch(input: string | URL, init?: RequestInit) {
      const url = new URL(input);
      if (url.protocol !== "https:" || url.hostname !== "files.example" || url.username)
        return publicFetch(input, init);
      remote.asked.push(url.href);
      return remote.answer(url);
    },
  };
});

const MCP = `${origin}/_tenon/mcp`;
const editor = { name: "Ed", email: "ed@example.com", password: "password123", role: "editor" };
type Fetch = ReturnType<typeof setup>["fetch"];

/** An MCP client whose requests go through the test's cookie jar. */
async function connect(fetch: Fetch) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP), { fetch }));
  return client;
}

/** Calls a tool and parses its JSON text. */
async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { text: string }[];
  return { isError: result.isError === true, data: JSON.parse(first!.text) };
}

const related = () => relational(undefined, undefined, { mcp: true });

const listTools = (fetch: Fetch) =>
  fetch(MCP, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

describe("the mcp endpoint", () => {
  it("answers 401 without a session", async () => {
    const { fetch } = setup();
    expect((await listTools(fetch)).status).toBe(401);
  });

  it("answers 403 to an API key", async () => {
    const { fetch, client } = await withAdmin(defineCms(base));
    const { key } = await client.apiKeys.create({
      name: "Agent",
      permissions: { "collection:posts": ["read"] },
    });
    const res = await fetch(MCP, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(res.status).toBe(403);
  });

  it.each([undefined, false])("answers 404 to a signed-in user with mcp: %s", async (mcp) => {
    const { fetch } = await withAdmin(defineCms({ ...base, mcp }));
    expect((await listTools(fetch)).status).toBe(404);
  });

  it("tells the admin in /schema whether the endpoint is on", async () => {
    const on = await withAdmin(defineCms(base));
    expect(await on.client.getSchema()).toMatchObject({ mcp: true });
    const off = await withAdmin(defineCms({ ...base, mcp: undefined }));
    expect(await off.client.getSchema()).not.toHaveProperty("mcp");
  });

  it("sends the instructions to a signed-in user", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const client = await connect(fetch);
    expect(client.getInstructions()).toContain("get_schema");
  });

  it("serves the 2026-07-28 revision with one JSON body per call", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const answers: string[] = [];
    const recording: Fetch = async (input, init) => {
      const res = await fetch(input, init);
      const version = new Headers(init?.headers).get("mcp-protocol-version");
      answers.push(`${version} ${res.headers.get("content-type")}`);
      return res;
    };
    const client = new Client(
      { name: "test", version: "1.0.0" },
      { versionNegotiation: { mode: { pin: "2026-07-28" } } },
    );
    await client.connect(new StreamableHTTPClientTransport(new URL(MCP), { fetch: recording }));

    expect((await client.listTools()).tools.map((tool) => tool.name)).toContain("get_schema");
    expect((await call(client, "get_schema")).data.collections.posts).toBeDefined();
    expect(new Set(answers)).toEqual(new Set(["2026-07-28 application/json"]));
  });

  it("answers with no-store", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const res = await listTools(fetch);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("takes a boolean or options", () => {
    defineCms({ ...base, mcp: false });
    defineCms({ ...base, mcp: true });
    defineCms({ ...base, mcp: { roles: { admin: true, editor: ["find_documents"] } } });
    // @ts-expect-error A string is no value.
    defineCms({ ...base, mcp: "on" });
    expect(() =>
      // @ts-expect-error A tool name MUST be known.
      defineCms({ ...base, mcp: { roles: { editor: ["drop_everything"] } } }),
    ).toThrow();
  });
});

describe("get_schema", () => {
  it("returns the collections with the caller's permissions, without the admin's parts", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const { data } = await call(await connect(fetch), "get_schema");

    expect(data.collections.posts.fields.title).toMatchObject({ type: "text", required: true });
    expect(data.collections.posts.access).toMatchObject({ create: true });
    expect(data.globals.site).toBeDefined();
    for (const key of ["admin", "roles", "email", "jobs", "mcp"])
      expect(data).not.toHaveProperty(key);
    expect(data.collections.posts).not.toHaveProperty("columns");
    expect(data.collections.posts).not.toHaveProperty("view");
  });
});

describe("the read tools", () => {
  it("lists, filters, sorts and selects documents", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    await cms.create("posts", { title: "B", views: 5 });
    await cms.create("posts", { title: "A", views: 20 });
    const client = await connect(fetch);

    const all = await call(client, "find_documents", { collection: "posts", sort: "title" });
    expect(all.data.documents.map((d: { title: string }) => d.title)).toEqual(["A", "B"]);

    const some = await call(client, "find_documents", {
      collection: "posts",
      where: { views: { gte: 10 } },
      select: "title",
    });
    expect(some.data.documents).toHaveLength(1);
    expect(some.data.documents[0]).toMatchObject({ title: "A" });
    expect(some.data.documents[0]).not.toHaveProperty("views");
  });

  it("reads one document, and returns an error for a missing id", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const post = await cms.create("posts", { title: "Hello" });
    const client = await connect(fetch);

    expect(
      (await call(client, "get_document", { collection: "posts", id: post.id })).data,
    ).toMatchObject({ title: "Hello" });
    const missing = await call(client, "get_document", { collection: "posts", id: "nope" });
    expect(missing.isError).toBe(true);
    expect(missing.data.message).toContain("nope");
  });

  it("reads a global", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    await cms.setGlobal("site", { name: "My Site" });
    const { data } = await call(await connect(fetch), "get_global", { global: "site" });
    expect(data).toMatchObject({ name: "My Site" });
  });

  it("shows a draft only to a read with draft: true", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    await cms.create("posts", { title: "Draft" }, { draft: true });
    const client = await connect(fetch);

    const published = await call(client, "find_documents", { collection: "posts" });
    expect(published.data.documents).toHaveLength(0);
    const drafts = await call(client, "find_documents", { collection: "posts", draft: true });
    expect(drafts.data.documents).toHaveLength(1);
  });

  it("points a plain read that finds nothing to draft: true", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const post = await cms.create("posts", { title: "Draft" }, { draft: true });
    const client = await connect(fetch);
    const read = (id: string, draft?: boolean) =>
      call(client, "get_document", { collection: "posts", id, draft });

    const plain = await read(post.id);
    expect(plain.isError).toBe(true);
    expect(plain.data.message).toContain("draft: true");
    expect((await read(post.id, true)).data).toMatchObject({ title: "Draft" });
    const missing = await read("nope", true);
    expect(missing.isError).toBe(true);
    expect(missing.data.message).toBe('No document "nope" in "posts".');
  });

  it.each([
    ["an unknown collection", { collection: "nope" }],
    ["an unknown field in where", { collection: "posts", where: { nope: 1 } }],
    ["an unknown operator", { collection: "posts", where: { views: { near: 1 } } }],
    ["an unknown field in select", { collection: "posts", select: "nope" }],
    ["an unknown key in sort", { collection: "posts", sort: "nope" }],
    ["an unknown path in populate", { collection: "posts", populate: "nope" }],
  ])("refuses %s", async (_, args) => {
    const { fetch } = await withAdmin(defineCms(base));
    const { isError, data } = await call(await connect(fetch), "find_documents", args);
    expect(isError).toBe(true);
    expect(data.message).toBeTruthy();
    expect(data.message).not.toBe("Internal Server Error");
  });

  it("returns relation ids unless populate or depth asks for more", async () => {
    const { fetch, cms } = await withAdmin(related());
    const { a, t1, m, p } = await seed(cms);
    const client = await connect(fetch);

    const one = await call(client, "get_document", { collection: "posts", id: p.id });
    expect(one.data).toMatchObject({ author: a.id, tags: [t1.id, expect.any(String)] });
    expect(one.data.seo.image).toBe(m.id);
    const list = await call(client, "find_documents", { collection: "posts" });
    expect(list.data.documents[0].author).toBe(a.id);

    const named = await call(client, "get_document", {
      collection: "posts",
      id: p.id,
      populate: "author",
    });
    expect(named.data.author).toMatchObject({ id: a.id, name: "Ann" });
    expect(named.data.tags[0]).toBe(t1.id);
    const deep = await call(client, "get_document", { collection: "posts", id: p.id, depth: 1 });
    expect(deep.data.tags[0]).toMatchObject({ id: t1.id, name: "one" });
  });

  it("accepts the data of a read back in an update", async () => {
    const { fetch, cms } = await withAdmin(related());
    const { a, p } = await seed(cms);
    const client = await connect(fetch);

    const { data } = await call(client, "get_document", { collection: "posts", id: p.id });
    const updated = await call(client, "update_document", { collection: "posts", id: p.id, data });
    expect(updated.isError).toBe(false);
    expect(await cms.findById("posts", p.id, { depth: 0 })).toMatchObject({
      title: "Hi",
      author: a.id,
    });
  });

  it("refuses a limit over 100", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const client = await connect(fetch);
    const result = await client.callTool({
      name: "find_documents",
      arguments: { collection: "posts", limit: 101 },
    });
    expect(result.isError).toBe(true);
  });
});

describe("the document write tools", () => {
  it("creates a published document as the user", async () => {
    const { fetch, cms, me } = await withAdmin(defineCms(base));
    const { data } = await call(await connect(fetch), "create_document", {
      collection: "posts",
      data: { title: "Hello" },
    });

    expect(data).toMatchObject({ title: "Hello", createdBy: me.id });
    expect(await cms.findById("posts", data.id)).toMatchObject({ title: "Hello" });
  });

  it("returns the path of a document's page with a write and a read, and null without a page", async () => {
    const { fetch } = await withAdmin(
      defineCms({
        ...base,
        collections: {
          ...base.collections,
          pages: {
            permalink: "/pages/{slug}",
            fields: { title: { type: "text" }, slug: { type: "slug" } },
          },
        },
      }),
    );
    const client = await connect(fetch);

    const created = await call(client, "create_document", {
      collection: "pages",
      data: { title: "About", slug: "about" },
      draft: true,
    });
    expect(created.data.permalink).toBe("/pages/about");
    const { id } = created.data;
    const updated = await call(client, "update_document", {
      collection: "pages",
      id,
      data: { slug: "us" },
      draft: true,
    });
    expect(updated.data.permalink).toBe("/pages/us");
    const published = await call(client, "publish_document", { collection: "pages", id });
    expect(published.data.permalink).toBe("/pages/us");

    const read = await call(client, "get_document", { collection: "pages", id });
    expect(read.data.permalink).toBe("/pages/us");
    const list = await call(client, "find_documents", { collection: "pages" });
    expect(list.data.documents[0].permalink).toBe("/pages/us");

    const post = await call(client, "create_document", {
      collection: "posts",
      data: { title: "No page" },
    });
    expect(post.data.permalink).toBeNull();
  });

  it("puts the locale of a write in front of the path", async () => {
    const { fetch } = await withAdmin(
      localized({ mcp: true, collections: { posts: { permalink: "/posts/{slug}" } } }).cms,
    );
    const { data } = await call(await connect(fetch), "create_document", {
      collection: "posts",
      data: { title: "Hallo", slug: "hallo" },
      locale: "de",
    });
    expect(data.permalink).toBe("/de/posts/hallo");
  });

  it("returns the field errors of invalid data and stores nothing", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const { isError, data } = await call(await connect(fetch), "create_document", {
      collection: "posts",
      data: {},
    });

    expect(isError).toBe(true);
    expect(data.errors.title).toBeTruthy();
    expect(await cms.find("posts")).toHaveLength(0);
  });

  it("saves a draft with draft: true, and publishes it", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const client = await connect(fetch);
    const { data } = await call(client, "create_document", {
      collection: "posts",
      data: { title: "Later" },
      draft: true,
    });
    expect(await cms.find("posts")).toHaveLength(0);

    await call(client, "publish_document", { collection: "posts", id: data.id });
    expect(await cms.find("posts")).toHaveLength(1);

    await call(client, "unpublish_document", { collection: "posts", id: data.id });
    expect(await cms.find("posts")).toHaveLength(0);
  });

  it("updates only the fields it receives", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const post = await cms.create("posts", { title: "A", views: 1 });
    const { data } = await call(await connect(fetch), "update_document", {
      collection: "posts",
      id: post.id,
      data: { views: 2 },
    });
    expect(data).toMatchObject({ title: "A", views: 2 });
  });

  it("replaces a group as a whole", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const post = await cms.create("posts", { title: "A", seo: { title: "S", noindex: true } });
    const { data } = await call(await connect(fetch), "update_document", {
      collection: "posts",
      id: post.id,
      data: { seo: { title: "New" } },
    });
    expect(data.seo).toEqual({ title: "New" });
  });

  it("sets updatedBy to the user", async () => {
    const { fetch, cms, me } = await withAdmin(defineCms(base));
    const post = await cms.create("posts", { title: "A" });
    const { data } = await call(await connect(fetch), "update_document", {
      collection: "posts",
      id: post.id,
      data: { title: "B" },
    });
    expect(data.updatedBy).toBe(me.id);
    expect((await cms.findById("posts", post.id))?.updatedBy).toBe(me.id);
  });

  it("returns an error for an update of a missing id", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const { isError } = await call(await connect(fetch), "update_document", {
      collection: "posts",
      id: "nope",
      data: { views: 2 },
    });
    expect(isError).toBe(true);
  });

  it("deletes a document", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const post = await cms.create("posts", { title: "Gone" });
    await call(await connect(fetch), "delete_document", { collection: "posts", id: post.id });
    expect(await cms.findById("posts", post.id)).toBeUndefined();
  });

  it("writes and reads the locale it is given", async () => {
    const { fetch } = await withAdmin(localized({ mcp: true }).cms);
    const client = await connect(fetch);
    const { data } = await call(client, "create_document", {
      collection: "posts",
      data: { title: "Hallo" },
      locale: "de",
    });
    await call(client, "update_document", {
      collection: "posts",
      id: data.id,
      data: { title: "Hello" },
      locale: "en",
    });

    const read = (locale: string) =>
      call(client, "get_document", { collection: "posts", id: data.id, locale });
    expect((await read("de")).data).toMatchObject({ title: "Hallo", locale: "de" });
    expect((await read("en")).data).toMatchObject({ title: "Hello", locale: "en" });
  });

  it("refuses to delete a document another one needs, and lists that one", async () => {
    const { fetch, cms } = await withAdmin(related());
    const { p } = await seed(cms);
    const pin = await cms.create("pages", { title: "p" });
    const note = await cms.create("notes", { post: p.id, pin: pin.id });

    const { isError, data } = await call(await connect(fetch), "delete_document", {
      collection: "posts",
      id: p.id,
    });
    expect(isError).toBe(true);
    expect(data.references).toEqual([{ collection: "notes", id: note.id }]);
    expect(await cms.findById("posts", p.id)).toBeDefined();
  });

  it("marks reads, additive writes and destructive writes", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const { tools } = await (await connect(fetch)).listTools();
    const marks = Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]));

    expect(marks.find_documents).toMatchObject({ readOnlyHint: true });
    expect(marks.create_document).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(marks.delete_document).toMatchObject({ readOnlyHint: false });
    expect(marks.delete_document?.destructiveHint).not.toBe(false);
  });
});

describe("the global write tools", () => {
  it("saves a global and keeps the fields it did not receive", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const { data } = await call(await connect(fetch), "set_global", {
      global: "site",
      data: { name: "My Site" },
    });
    expect(data).toMatchObject({ name: "My Site" });
    expect(await cms.getGlobal("site")).toMatchObject({ name: "My Site" });
  });

  it("replaces a group of a global as a whole", async () => {
    const { fetch, cms } = await withAdmin(
      defineCms({
        ...base,
        globals: {
          site: {
            fields: {
              seo: {
                type: "group",
                fields: { title: { type: "text" }, noindex: { type: "boolean" } },
              },
            },
          },
        },
      }),
    );
    await cms.setGlobal("site", { seo: { title: "T", noindex: true } });
    await call(await connect(fetch), "set_global", {
      global: "site",
      data: { seo: { title: "New" } },
    });
    expect((await cms.getGlobal("site")).seo).toEqual({ title: "New" });
  });

  it("saves a draft of a global, then publishes and unpublishes it", async () => {
    const { fetch, cms } = await withAdmin(defineCms(base));
    const client = await connect(fetch);
    await call(client, "set_global", { global: "site", data: { name: "Next" }, draft: true });
    expect(await cms.getGlobal("site")).not.toMatchObject({ name: "Next" });
    const read = (draft: boolean) => call(client, "get_global", { global: "site", draft });
    expect((await read(true)).data).toMatchObject({ name: "Next" });
    expect((await read(false)).data).not.toMatchObject({ name: "Next" });

    await call(client, "publish_global", { global: "site" });
    expect(await cms.getGlobal("site")).toMatchObject({ name: "Next" });

    const { isError } = await call(client, "unpublish_global", { global: "site" });
    expect(isError).toBe(false);
  });

  it("refuses an unknown global", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const { isError } = await call(await connect(fetch), "set_global", {
      global: "nope",
      data: {},
    });
    expect(isError).toBe(true);
  });

  it("lists the fourteen content tools and the three upload tools", async () => {
    const { fetch } = await withAdmin(defineCms(base));
    const { tools } = await (await connect(fetch)).listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "complete_upload",
      "create_document",
      "create_upload",
      "delete_document",
      "find_documents",
      "get_document",
      "get_global",
      "get_schema",
      "publish_document",
      "publish_global",
      "schedule_document",
      "schedule_global",
      "set_global",
      "unpublish_document",
      "unpublish_global",
      "update_document",
      "upload_from_url",
    ]);
  });
});

describe("the schedule tools", () => {
  const scheduled = () =>
    defineCms({
      ...base,
      collections: {
        posts: { ...base.collections.posts, schedule: true },
        notes: { fields: { title: { type: "text" } } },
      },
      globals: { site: { ...base.globals.site, schedule: true } },
    });

  it("publishes a document and a global when the job clock reaches the time", async () => {
    const { fetch, cms } = await withAdmin(scheduled());
    const client = await connect(fetch);
    const post = await cms.create("posts", { title: "Later" }, { draft: true });
    await cms.setGlobal("site", { name: "Later" }, { draft: true });
    const at = "2020-01-01T09:00:00+01:00";

    const doc = await call(client, "schedule_document", {
      collection: "posts",
      id: post.id,
      action: "publish",
      at,
    });
    const global = await call(client, "schedule_global", { global: "site", action: "publish", at });
    expect(doc).toMatchObject({ isError: false, data: { action: "publish", at } });
    expect(global.isError).toBe(false);
    expect(await cms.findById("posts", post.id)).toBeUndefined();

    await cms.jobs.run();
    expect(await cms.findById("posts", post.id)).toMatchObject({ title: "Later" });
    expect(await cms.getGlobal("site")).toMatchObject({ name: "Later" });
  });

  it("refuses a time without an offset, an entry without scheduling and a missing document", async () => {
    const { fetch, cms } = await withAdmin(scheduled());
    const client = await connect(fetch);
    const post = await cms.create("posts", { title: "A" }, { draft: true });
    const note = await cms.create("notes", { title: "N" }, { draft: true });
    const args = (collection: string, id: string, at = "2027-01-01T09:00:00Z") => ({
      collection,
      id,
      action: "publish",
      at,
    });

    const local = await client.callTool({
      name: "schedule_document",
      arguments: args("posts", post.id, "2027-01-01T09:00:00"),
    });
    expect(local.isError).toBe(true);
    expect(await call(client, "schedule_document", args("notes", note.id))).toMatchObject({
      isError: true,
      data: { errors: { "": expect.stringContaining("Scheduling is off") } },
    });
    expect(await call(client, "schedule_document", args("posts", "nope"))).toMatchObject({
      isError: true,
      data: { message: expect.stringContaining('No document "nope"') },
    });
    expect(await cms.jobs.run()).toMatchObject({ ran: 0 });
  });
});

describe("access rules", () => {
  const guarded = () =>
    defineCms({
      ...base,
      collections: {
        ...base.collections,
        pages: {
          fields: {
            title: { type: "text" },
            secret: { type: "text", access: { read: ["admin"] } },
          },
          access: { create: ["admin"] },
        },
      },
    });

  async function asEditor() {
    const env = await withAdmin(guarded());
    await env.create({
      name: "Ed",
      email: "ed@example.com",
      password: "password123",
      role: "editor",
    });
    const editor = setup(env.cms);
    await editor.client.signIn({ email: "ed@example.com", password: "password123" });
    return { cms: env.cms, client: await connect(editor.fetch) };
  }

  it("refuses a write the user's role may not do, and stores nothing", async () => {
    const { cms, client } = await asEditor();
    const { isError, data } = await call(client, "create_document", {
      collection: "pages",
      data: { title: "X" },
    });
    expect(isError).toBe(true);
    expect(data.message).toBeTruthy();
    expect(await cms.find("pages")).toHaveLength(0);
  });

  it("hides a field the user may not read, and refuses a filter on it", async () => {
    const { cms, client } = await asEditor();
    await cms.create("pages", { title: "X", secret: "s3cret" });

    const read = await call(client, "find_documents", { collection: "pages" });
    expect(read.data.documents[0]).not.toHaveProperty("secret");
    const filtered = await call(client, "find_documents", {
      collection: "pages",
      where: { secret: "s3cret" },
    });
    expect(filtered.isError).toBe(true);
  });

  it("shows the user's own permissions in get_schema", async () => {
    const { client } = await asEditor();
    const { data } = await call(client, "get_schema");
    expect(data.collections.pages.access).toMatchObject({ create: false });
  });
});

describe("the instructions", () => {
  const pages = () =>
    defineCms({
      ...base,
      collections: {
        ...base.collections,
        authors: { fields: { name: { type: "text", required: true } } },
        pages: {
          fields: {
            title: { type: "text", required: true },
            sections: {
              type: "blocks",
              blocks: {
                hero: {
                  fields: {
                    heading: { type: "text", required: true },
                    body: { type: "richtext", allowed: ["bold", "link"] },
                    author: { type: "relation", collection: "authors" },
                  },
                },
                quote: { fields: { text: { type: "text", required: true } } },
              },
            },
          },
        },
      },
    });
  const paragraph = (text: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

  it("describe block items and rich text the way a write takes them", async () => {
    const { fetch, cms } = await withAdmin(pages());
    const ann = await cms.create("authors", { name: "Ann" });
    const client = await connect(fetch);

    const created = await call(client, "create_document", {
      collection: "pages",
      data: {
        title: "Home",
        sections: [{ blockType: "hero", heading: "Hi", body: paragraph("Hello"), author: ann.id }],
      },
    });
    expect(created.isError).toBe(false);

    const { data } = await call(client, "get_document", {
      collection: "pages",
      id: created.data.id,
    });
    expect(data.sections[0]).toMatchObject({
      id: expect.any(String),
      blockType: "hero",
      body: paragraph("Hello"),
      author: ann.id,
    });

    const sections = [...data.sections, { blockType: "quote", text: "Less is more." }];
    const updated = await call(client, "update_document", {
      collection: "pages",
      id: data.id,
      data: { sections },
    });
    expect(updated.isError).toBe(false);
    const stored = await cms.findById("pages", data.id, { depth: 0 });
    expect(stored?.sections?.map((item) => item.blockType)).toEqual(["hero", "quote"]);
    expect(stored?.sections?.[0]?.id).toBe(data.sections[0].id);

    const bad = await call(client, "update_document", {
      collection: "pages",
      id: data.id,
      data: { sections: [...sections, { blockType: "quote" }] },
    });
    expect(bad.isError).toBe(true);
    expect(Object.keys(bad.data.errors)).toEqual(["sections.2.text"]);
  });

  it("drop a field the schema does not have, at the top level and in a block item", async () => {
    const { fetch, cms } = await withAdmin(pages());
    const created = await call(await connect(fetch), "create_document", {
      collection: "pages",
      data: {
        title: "Home",
        extra: "x",
        sections: [{ blockType: "quote", text: "Hi", extra: "x" }],
      },
    });
    expect(created.isError).toBe(false);

    const stored = await cms.findById("pages", created.data.id, { depth: 0 });
    expect(stored).not.toHaveProperty("extra");
    expect(stored?.sections?.[0]).toEqual({
      id: expect.any(String),
      blockType: "quote",
      text: "Hi",
    });
  });

  it("describe the values a link field takes", async () => {
    const { fetch, cms } = await withAdmin(
      defineCms({
        ...base,
        collections: {
          ...base.collections,
          pages: {
            permalink: "/{slug}",
            fields: { title: { type: "text" }, slug: { type: "slug" } },
          },
          banners: { fields: { url: { type: "link" }, page: { type: "link" } } },
        },
      }),
    );
    const about = await cms.create("pages", { title: "About", slug: "about" });
    const url = { href: "https://example.com" };
    const page = { reference: { collection: "pages", id: about.id } };

    const created = await call(await connect(fetch), "create_document", {
      collection: "banners",
      data: { url, page },
    });
    expect(created.isError).toBe(false);
    expect(await cms.findById("banners", created.data.id, { populate: false })).toMatchObject({
      url,
      page,
    });
  });

  it("describe the rich text a field without allowed takes", async () => {
    const { fetch, cms } = await withAdmin(
      defineCms({
        ...base,
        collections: {
          ...base.collections,
          pages: {
            permalink: "/{slug}",
            fields: { title: { type: "text" }, slug: { type: "slug" } },
          },
          articles: { fields: { body: { type: "richtext" } } },
        },
      }),
    );
    const about = await cms.create("pages", { title: "About", slug: "about" });
    const text = (value: string, marks?: object[]) => ({ type: "text", text: value, marks });
    const item = (value: string) => ({
      type: "listItem",
      content: [{ type: "paragraph", content: [text(value)] }],
    });
    const body = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
        {
          type: "paragraph",
          content: [
            text("Bold", [{ type: "bold" }]),
            text(" and "),
            text("italic", [{ type: "italic" }]),
            text(" and "),
            text("a site", [{ type: "link", attrs: { href: "https://example.com" } }]),
            text(" and "),
            text("a page", [
              { type: "link", attrs: { reference: { collection: "pages", id: about.id } } },
            ]),
          ],
        },
        { type: "bulletList", content: [item("One"), item("Two")] },
        { type: "orderedList", content: [item("First")] },
        { type: "blockquote", content: [{ type: "paragraph", content: [text("Quote")] }] },
      ],
    };

    const created = await call(await connect(fetch), "create_document", {
      collection: "articles",
      data: { body },
    });
    expect(created.isError).toBe(false);
    const stored = await cms.findById("articles", created.data.id, { richtext: "json" });
    expect(stored?.body?.content?.map((node) => node.type)).toEqual([
      "heading",
      "paragraph",
      "bulletList",
      "orderedList",
      "blockquote",
    ]);
  });
});

describe("uploads", () => {
  /** A site with a media library, a signed-in admin and an MCP client. */
  async function mediaSite(media: Partial<MediaOptions> = {}) {
    const env = withMedia(media, { mcp: true });
    await env.client.signUp(admin);
    return { ...env, mcp: await connect(env.fetch) };
  }

  const dot = { filename: "dot.png", mimeType: "image/png", size: png.length };

  it("lists no upload tools with media: false", async () => {
    const { fetch } = await withAdmin(defineCms({ ...base, media: false }));
    const { tools } = await (await connect(fetch)).listTools();
    const names = tools.map((tool) => tool.name);
    expect(names).toContain("create_document");
    expect(names).not.toContain("create_upload");
    expect(names).not.toContain("complete_upload");
  });

  it("uploads a file the way the instructions say", async () => {
    const { cms, mcp } = await mediaSite();
    expect(mcp.getInstructions()).toContain("create_upload");

    const plan = await call(mcp, "create_upload", dot);
    expect(plan.isError).toBe(false);
    const parts = [];
    for (const { n, url } of plan.data.parts as { n: number; url: string }[]) {
      expect(new URL(url).origin).toBe(origin);
      const body = png.slice((n - 1) * plan.data.partSize, n * plan.data.partSize);
      // No cookie, no content type and no Origin, like `curl -T`.
      const res = await cms.fetch(new Request(url, { method: "PUT", body }));
      expect(res.status).toBe(200);
      parts.push({ n, etag: (await res.json()).etag });
    }

    const id = plan.data.id;
    const done = await call(mcp, "complete_upload", { id, parts, alt: "A dot" });
    expect(done.data).toMatchObject({ filename: "dot.png", alt: "A dot" });
    expect(await cms.find("media")).toMatchObject([{ id: done.data.id, alt: "A dot" }]);
  });

  it("tells an agent that sent no ETags what to send, and keeps the upload", async () => {
    const storage = { ...local({ dir: tmpDir(), partSize: 1024 }), keepsParts: false };
    const { cms, mcp } = await mediaSite({ storage });
    const plan = await call(mcp, "create_upload", dot);
    const parts = [];
    for (const { n, url } of plan.data.parts as { n: number; url: string }[]) {
      const body = png.slice((n - 1) * plan.data.partSize, n * plan.data.partSize);
      const res = await cms.fetch(new Request(url, { method: "PUT", body }));
      parts.push({ n, etag: (await res.json()).etag });
    }

    const without = await call(mcp, "complete_upload", { id: plan.data.id });
    expect(without.isError).toBe(true);
    expect(JSON.stringify(without.data)).toMatch(/etag/i);
    const done = await call(mcp, "complete_upload", { id: plan.data.id, parts });
    expect(done.data).toMatchObject({ filename: "dot.png" });
  });

  it("refuses create_upload for a user without the right to upload", async () => {
    const env = withMedia({ access: { create: ["admin"] } }, { mcp: true });
    await env.client.signUp(admin);
    await postJson(env.fetch, "/auth/admin/create-user", editor);
    const ed = setup(env.cms);
    await ed.client.signIn(editor);

    const { isError } = await call(await connect(ed.fetch), "create_upload", dot);
    expect(isError).toBe(true);
    const own = await call(await connect(env.fetch), "create_upload", dot);
    expect(own.isError).toBe(false);
  });

  it("refuses a type the library does not take, and stores nothing", async () => {
    const { cms, mcp } = await mediaSite({ accept: ["image/*"] });
    const { isError, data } = await call(mcp, "create_upload", {
      filename: "a.pdf",
      mimeType: "application/pdf",
      size: 10,
    });
    expect(isError).toBe(true);
    expect(data.errors).toBeTruthy();
    expect(await cms.find("media")).toHaveLength(0);
  });

  it("refuses complete_upload for an unknown id and for another user's upload", async () => {
    const env = await mediaSite();
    const unknown = await call(env.mcp, "complete_upload", { id: "missing" });
    expect(unknown.isError).toBe(true);
    expect(unknown.data.message).toContain("create_upload");

    const plan = await call(env.mcp, "create_upload", dot);
    await env.cms.fetch(new Request(plan.data.parts[0].url, { method: "PUT", body: png }));
    await postJson(env.fetch, "/auth/admin/create-user", editor);
    const ed = setup(env.cms);
    await ed.client.signIn(editor);
    const foreign = await call(await connect(ed.fetch), "complete_upload", { id: plan.data.id });
    expect(foreign.isError).toBe(true);
    expect(await env.cms.find("media")).toHaveLength(0);
  });
});

describe("upload_from_url", () => {
  afterEach(() => {
    remote.answer = () => new Response(null, { status: 404 });
    remote.asked = [];
  });

  async function mediaSite(media: Partial<MediaOptions> = {}) {
    const env = withMedia(media, { mcp: true });
    await env.client.signUp(admin);
    return { ...env, mcp: await connect(env.fetch) };
  }

  const file = (body: Uint8Array, headers: Record<string, string> = {}) =>
    new Response(body as BodyInit, {
      headers: { "content-type": "image/png", "content-length": String(body.length), ...headers },
    });
  const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

  it("stores the file of a URL and returns the media document", async () => {
    const { cms, mcp } = await mediaSite();
    remote.answer = () => file(png300);

    const { isError, data } = await call(mcp, "upload_from_url", {
      url: "https://files.example/img/hero.png?size=large",
      alt: "A hero",
      folder: "heroes",
    });
    expect(isError).toBe(false);
    expect(data).toMatchObject({
      filename: "hero.png",
      mimeType: "image/png",
      size: png300.length,
      alt: "A hero",
      folder: "heroes",
    });
    expect(await cms.find("media")).toMatchObject([{ id: data.id, alt: "A hero" }]);
  });

  it("stores a file that comes without a length", async () => {
    const { mcp } = await mediaSite();
    remote.answer = () =>
      new Response(new Blob([png300 as BlobPart]).stream(), {
        headers: { "content-type": "image/png" },
      });

    const { data } = await call(mcp, "upload_from_url", { url: "https://files.example/a.png" });
    expect(data).toMatchObject({ filename: "a.png", size: png300.length });
  });

  it("stores the file of a chat, with the name and type ChatGPT sends", async () => {
    const { mcp } = await mediaSite();
    remote.answer = () => file(png, { "content-type": "application/octet-stream" });

    const { isError, data } = await call(mcp, "upload_from_url", {
      file: {
        download_url: "https://files.example/download?id=file_1",
        file_id: "file_1",
        mime_type: "image/png",
        file_name: "pizza.png",
      },
    });
    expect(isError).toBe(false);
    expect(data).toMatchObject({ filename: "pizza.png", mimeType: "image/png" });
  });

  it("takes the type from mimeType, else from the answer, else from the filename", async () => {
    const { mcp } = await mediaSite();
    const upload = async (headers: Record<string, string>, input: Record<string, unknown>) => {
      remote.answer = () => file(png, headers);
      const { data } = await call(mcp, "upload_from_url", {
        url: "https://files.example/a.png",
        ...input,
      });
      return data.mimeType;
    };

    expect(await upload({ "content-type": "image/gif" }, { mimeType: "image/png" })).toBe(
      "image/png",
    );
    expect(await upload({ "content-type": "image/png; charset=binary" }, {})).toBe("image/png");
    expect(await upload({ "content-type": "application/octet-stream" }, {})).toBe("image/png");

    remote.answer = () => file(png, { "content-type": "application/octet-stream" });
    const unknown = await call(mcp, "upload_from_url", { url: "https://files.example/download" });
    expect(unknown.isError).toBe(true);
    expect(unknown.data.message).toContain("mimeType");
  });

  it("refuses a URL the server must not fetch, both inputs at once and neither", async () => {
    const { cms, mcp } = await mediaSite();
    const refused = async (input: Record<string, unknown>) => {
      const { isError, data } = await call(mcp, "upload_from_url", input);
      expect(isError).toBe(true);
      return data.message as string;
    };

    expect(await refused({ url: "http://files.example/a.png" })).toContain("https");
    expect(await refused({ url: "https://user:pass@files.example/a.png" })).toContain(
      "credentials",
    );
    expect(await refused({ url: "https://127.0.0.1/a.png" })).toContain("public");
    expect(await refused({ url: "https://10.0.0.8/a.png" })).toContain("public");
    expect(await refused({ url: "not a url" })).toBeTruthy();
    expect(await refused({})).toContain("url or file");
    const both = {
      url: "https://files.example/a.png",
      file: { download_url: "https://files.example/b.png", file_id: "f" },
    };
    expect(await refused(both)).toContain("url or file");
    expect(remote.asked).toEqual([]);
    expect(await cms.find("media")).toHaveLength(0);
  });

  it("follows three redirects, and refuses a fourth and one to http", async () => {
    const { cms, mcp } = await mediaSite();
    const hops = (count: number) => (url: URL) => {
      const n = Number(url.searchParams.get("n") ?? 0);
      return n < count ? redirect(`/a.png?n=${n + 1}`) : file(png);
    };

    remote.answer = hops(3);
    const three = await call(mcp, "upload_from_url", { url: "https://files.example/a.png" });
    expect(three.isError).toBe(false);

    remote.answer = hops(4);
    const four = await call(mcp, "upload_from_url", { url: "https://files.example/a.png" });
    expect(four.isError).toBe(true);
    expect(four.data.message).toContain("redirect");

    remote.answer = () => redirect("http://files.example/a.png");
    const plain = await call(mcp, "upload_from_url", { url: "https://files.example/a.png" });
    expect(plain.isError).toBe(true);
    expect(plain.data.message).toContain("https");

    remote.answer = () => redirect("https://169.254.169.254/latest/meta-data");
    const inner = await call(mcp, "upload_from_url", { url: "https://files.example/a.png" });
    expect(inner.isError).toBe(true);
    expect(inner.data.message).toContain("public");
    expect(await cms.find("media")).toHaveLength(1);
  });

  it("stops at the size limit and stores nothing, also when the length lies", async () => {
    const { cms, mcp } = await mediaSite({ maxSize: 200 });
    const url = "https://files.example/a.png";

    remote.answer = () => file(png300);
    expect((await call(mcp, "upload_from_url", { url })).isError).toBe(true);

    remote.answer = () => file(png300, { "content-length": "100" });
    expect((await call(mcp, "upload_from_url", { url })).isError).toBe(true);

    remote.answer = () =>
      new Response(new Blob([png300 as BlobPart]).stream(), {
        headers: { "content-type": "image/png" },
      });
    expect((await call(mcp, "upload_from_url", { url })).isError).toBe(true);

    expect(await cms.find("media")).toHaveLength(0);
    expect(
      await call(mcp, "create_upload", { filename: "a.png", mimeType: "image/png", size: 100 }),
    ).toMatchObject({ isError: false });
  });

  it("answers a failed fetch with the status and never with the body", async () => {
    const { mcp } = await mediaSite();
    remote.answer = () => new Response("an internal page", { status: 404 });

    const { isError, data } = await call(mcp, "upload_from_url", {
      url: "https://files.example/a.png",
    });
    expect(isError).toBe(true);
    expect(data.message).toContain("404");
    expect(JSON.stringify(data)).not.toContain("internal");
  });

  it("refuses a type the library does not take and a user without the right to upload", async () => {
    const env = withMedia({ accept: ["image/*"], access: { create: ["admin"] } }, { mcp: true });
    await env.client.signUp(admin);
    await postJson(env.fetch, "/auth/admin/create-user", editor);
    const ed = setup(env.cms);
    await ed.client.signIn(editor);
    remote.answer = () => file(png);

    const foreign = await call(await connect(ed.fetch), "upload_from_url", {
      url: "https://files.example/a.png",
    });
    expect(foreign.isError).toBe(true);

    remote.answer = () => file(png, { "content-type": "application/pdf" });
    const pdf = await call(await connect(env.fetch), "upload_from_url", {
      url: "https://files.example/a.pdf",
    });
    expect(pdf.isError).toBe(true);
    expect(pdf.data.errors).toBeTruthy();
    expect(await env.cms.find("media")).toHaveLength(0);
  });

  it("is listed with a media library only, as an additive write that reaches the web", async () => {
    const off = await withAdmin(defineCms({ ...base, media: false }));
    const without = await (await connect(off.fetch)).listTools();
    expect(without.tools.map((tool) => tool.name)).not.toContain("upload_from_url");

    const { mcp } = await mediaSite();
    expect(mcp.getInstructions()).toContain("upload_from_url");
    const tool = (await mcp.listTools()).tools.find(({ name }) => name === "upload_from_url")!;
    expect(tool.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: true,
    });
    // ChatGPT fills a field listed here with a file of the chat, and checks the four properties.
    expect(tool._meta).toMatchObject({ "openai/fileParams": ["file"] });
    const schema = tool.inputSchema.properties!.file as {
      properties: object;
      required: string[];
    };
    expect(Object.keys(schema.properties).sort()).toEqual([
      "download_url",
      "file_id",
      "file_name",
      "mime_type",
    ]);
    expect([...schema.required].sort()).toEqual(["download_url", "file_id"]);
  });
});

describe("the tools of each role", () => {
  type Roles = Record<string, boolean | string[]>;
  const limited = (roles: Roles, extra: object = {}) =>
    withEditor(defineCms({ ...base, ...extra, mcp: { roles: roles as never } }));
  const toolNames = async (fetch: Fetch) =>
    (await (await connect(fetch)).listTools()).tools.map((tool) => tool.name).sort();

  it("lists the tools of the role's list, with get_schema", async () => {
    const { fetch, editor } = await limited({ admin: true, editor: ["find_documents"] });

    expect(await toolNames(editor.fetch)).toEqual(["find_documents", "get_schema"]);
    expect(await toolNames(fetch)).toContain("delete_document");
  });

  it("refuses a call of a tool outside the role's list", async () => {
    const { cms, editor } = await limited({ editor: ["find_documents"] });
    const client = await connect(editor.fetch);

    const result = await client
      .callTool({
        name: "create_document",
        arguments: { collection: "posts", data: { title: "A" } },
      })
      .catch((error: Error) => ({ isError: true, error }));

    expect(result.isError).toBe(true);
    expect(await cms.find("posts")).toHaveLength(0);
  });

  it.each([
    ["is not listed", { admin: true }],
    ["is false", { admin: true, editor: false }],
    ["has an empty list", { admin: true, editor: [] }],
  ])("answers 403 to a role that %s", async (_, roles) => {
    const { fetch, editor } = await limited(roles);
    expect((await listTools(editor.fetch)).status).toBe(403);
    expect((await listTools(fetch)).status).toBe(200);
  });

  it("refuses an agent token to a role without the tools, and keeps its list", async () => {
    const { editor } = await limited({ admin: true });
    await expect(
      editor.client.agentTokens.create({ name: "Agent", expiresIn: 30 * 86_400 }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(editor.client.agentTokens.list()).resolves.toEqual([]);
  });

  it("counts a role change at the next request", async () => {
    const { fetch, editor } = await limited(
      { admin: true, editor: true },
      { roles: { author: {} } },
    );
    expect((await listTools(editor.fetch)).status).toBe(200);

    await postJson(fetch, "/auth/admin/set-role", { userId: editor.id, role: "author" });
    expect((await listTools(editor.fetch)).status).toBe(403);
  });

  it("tells each user in /schema whether they can use the tools", async () => {
    const { client, editor } = await limited({ admin: true });
    expect(await client.getSchema()).toMatchObject({ mcp: true });
    expect(await editor.client.getSchema()).not.toHaveProperty("mcp");
  });

  it.each([
    ["an unknown role", { writer: true }, /unknown role "writer"/],
    ["an unknown tool", { editor: ["drop_everything"] }, /unknown tool "drop_everything"/],
    ["create_upload without complete_upload", { editor: ["create_upload"] }, /complete_upload/],
  ])("refuses %s at startup", (_, roles, message) => {
    expect(() => defineCms({ ...base, mcp: { roles: roles as never } })).toThrow(message);
  });
});
