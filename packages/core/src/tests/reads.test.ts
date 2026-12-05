import { beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import type { DocumentOf, GlobalOf } from "../client/index.ts";
import { type Access, defineCms } from "../index.ts";
import { libsqlDialect } from "../db/index.ts";
import { withDatabase } from "../cms/create-cms.ts";
import { durableObject } from "../integrations/cloudflare/index.ts";
import { libsql } from "../integrations/libsql/index.ts";
import { s3 } from "../media/storage/s3/index.ts";
import {
  admin,
  base,
  define,
  fresh,
  localized,
  origin,
  setup,
  status,
  type Env,
  testDatabase,
} from "./setup.ts";

let cms: Env["cms"];
let client: Env["client"];
let fetchWithSession: Env["fetchWithSession"];
beforeEach(() => {
  ({ cms, client, fetchWithSession } = fresh());
});

describe("reads", () => {
  beforeEach(async () => {
    await cms.create("posts", { title: "A", views: 1, featured: true });
    await cms.create("posts", { title: "B", views: 2, featured: false });
    await cms.create("posts", { title: "C", views: 2, featured: true });
  });

  it("are public and newest first", async () => {
    expect((await client.find("posts")).map((p) => p.title)).toEqual(["C", "B", "A"]);
  });

  it("filter by field, coerced to its type", async () => {
    expect((await client.find("posts", { where: { featured: true } })).map((p) => p.title)).toEqual(
      ["C", "A"],
    );
    expect(
      (await client.find("posts", { where: { views: 2, featured: false } })).map((p) => p.title),
    ).toEqual(["B"]);
  });

  it("filter by null as the query value null, and ignore empty or undefined values", async () => {
    await cms.create("posts", { title: "D" });
    expect(
      (await client.find("posts", { where: { featured: null, views: null } })).map((p) => p.title),
    ).toEqual(["D"]);
    const res = await cms.fetch(new Request(`${origin}/_tenon/collections/posts?views=null`));
    expect((await res.json()).map((p: { title: string }) => p.title)).toEqual(["D"]);
    const empty = await cms.fetch(new Request(`${origin}/_tenon/collections/posts?views=&title=`));
    expect(await empty.json()).toHaveLength(4);
    expect(await client.find("posts", { where: { views: undefined } })).toHaveLength(4);
  });

  it("limit results", async () => {
    expect(await client.find("posts", { limit: 2 })).toHaveLength(2);
    expect(await client.findOne("posts", { where: { views: 2 } })).toMatchObject({ title: "C" });
  });

  it.each([
    "?nope=1",
    "?seo=x",
    "?limit=0",
    "?limit=-1",
    "?limit=abc",
    "?views=abc",
    "?featured=yes",
  ])("reject %s", async (query) => {
    expect(
      (await cms.fetch(new Request(`${origin}/_tenon/collections/posts${query}`))).status,
    ).toBe(400);
  });

  it.each([0, -1, 1.5, "x", Infinity, Number.NaN])("reject a local limit of %s", async (limit) => {
    await expect(cms.find("posts", { limit: limit as number })).rejects.toMatchObject({
      errors: { limit: "Invalid limit" },
    });
  });

  it("answer an invalid limit over HTTP with 400 and the same message", async () => {
    const res = await cms.fetch(new Request(`${origin}/_tenon/collections/posts?limit=1.5`));
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe("Invalid limit");
  });

  it("return 404 for unknown names", async () => {
    expect(await status(client.find("pages" as never))).toBe(404);
    expect(await status(client.getGlobal("nope" as never))).toBe(404);
    expect(await status(client.findById("posts", "missing"))).toBe(404);
  });
});

describe("local API", () => {
  it("rejects unknown filter fields before they reach SQL", async () => {
    await expect(cms.find("posts", { where: { "x') OR 1=1 --": 1 } as never })).rejects.toThrow(
      /Unknown field/,
    );
  });

  it("rejects group keys in where", async () => {
    await expect(cms.find("posts", { where: { seo: null } as never })).rejects.toThrow(
      /not filterable/,
    );
    () => {
      // @ts-expect-error `seo` is a group
      cms.find("posts", { where: { seo: null } });
      // @ts-expect-error `seo` is a group
      client.find("posts", { where: { seo: "x" } });
    };
  });

  it("matches empty or missing fields with null and ignores undefined", async () => {
    await cms.create("posts", { title: "A", views: null });
    await cms.create("posts", { title: "B" });
    await cms.create("posts", { title: "C", views: 3 });
    const titles = async (views: number | null | undefined) =>
      (await cms.find("posts", { where: { views } })).map((p) => p.title);
    expect(await titles(null)).toEqual(["B", "A"]);
    expect(await titles(undefined)).toEqual(["C", "B", "A"]);
    expect(await titles(3)).toEqual(["C"]);
  });

  it("keeps instances apart", async () => {
    await cms.create("posts", { title: "A" });
    expect(await setup().cms.find("posts")).toEqual([]);
  });
});

describe("queries", () => {
  const events = (access?: Access) =>
    setup(
      defineCms({
        collections: {
          events: {
            fields: {
              title: { type: "text", required: true },
              views: { type: "number" },
              featured: { type: "boolean" },
              day: { type: "date" },
              kind: { type: "select", options: ["talk", "workshop"] },
              seo: { type: "group", fields: { title: { type: "text" } } },
            },
            ...(access && { access }),
          },
        },
        database: testDatabase(),
        secret: base.secret,
        auth: base.auth,
        media: false,
      }),
    );
  type Events = ReturnType<typeof events>;

  // Created in this order, so the default order is D, C, B, A.
  async function seedEvents({ cms }: Events) {
    await cms.create("events", {
      title: "Alpha",
      views: 10,
      featured: true,
      day: "2026-01-10",
      kind: "talk",
    });
    await cms.create("events", {
      title: "beta",
      views: 2,
      featured: false,
      day: "2026-02-01",
      kind: "workshop",
    });
    await cms.create("events", { title: "Gamma", views: 2, kind: "talk" });
    await cms.create("events", { title: "delta" });
  }
  const titles = (docs: { title?: unknown }[]) => docs.map((d) => d.title);

  it("filter with operators over HTTP and in the local API", async () => {
    const env = events();
    await seedEvents(env);
    const cases: [object, string[]][] = [
      [{ views: { gt: 2 } }, ["Alpha"]],
      [{ views: { gte: 2 } }, ["Gamma", "beta", "Alpha"]],
      [{ views: { lt: 10 } }, ["Gamma", "beta"]],
      [{ views: { lte: 2, gt: 1 } }, ["Gamma", "beta"]],
      [{ views: { ne: 2 } }, ["delta", "Alpha"]],
      [{ views: { in: [2, 10] } }, ["Gamma", "beta", "Alpha"]],
      [{ views: { notIn: [2] } }, ["delta", "Alpha"]],
      [{ kind: { notIn: ["talk", "workshop"] } }, ["delta"]],
      [{ views: { eq: null } }, ["delta"]],
      [{ views: { ne: null } }, ["Gamma", "beta", "Alpha"]],
      [{ title: { contains: "ALP" } }, ["Alpha"]],
      [{ title: { contains: "ta" } }, ["delta", "beta"]],
      [{ title: { eq: "beta" } }, ["beta"]],
      [{ day: { gte: "2026-01-15" } }, ["beta"]],
      [{ day: { lt: "2026-02-01" } }, ["Alpha"]],
      [{ featured: { ne: true } }, ["delta", "Gamma", "beta"]],
      [{ kind: { in: ["workshop"] } }, ["beta"]],
      [{ kind: "talk", views: { gt: 5 } }, ["Alpha"]],
      [{ createdAt: { gt: "2000-01-01" } }, ["delta", "Gamma", "beta", "Alpha"]],
      [{ updatedAt: { lt: "2000-01-01T00:00:00.000Z" } }, []],
    ];
    for (const [where, expected] of cases) {
      expect(
        titles(await env.client.find("events", { where } as never)),
        JSON.stringify(where),
      ).toEqual(expected);
      expect(titles(await env.cms.find("events", { where } as never))).toEqual(expected);
    }
  });

  it("filter by the exact createdAt a read returns", async () => {
    const env = events();
    const doc = await env.cms.create("events", { title: "A" });
    const found = await env.client.find("events", { where: { createdAt: doc.createdAt } });
    expect(found.map((d) => d.id)).toEqual([doc.id]);
  });

  it("filter documents that were never published with publishedAt null", async () => {
    const env = events();
    await env.cms.create("events", { title: "Live" });
    await env.cms.create("events", { title: "Draft" }, { draft: true });
    const drafts = env.cms.withDrafts();
    expect(titles(await drafts.find("events", { where: { publishedAt: null } }))).toEqual([
      "Draft",
    ]);
    expect(titles(await drafts.find("events", { where: { publishedAt: { ne: null } } }))).toEqual([
      "Live",
    ]);
  });

  it("filter documents with unsaved changes by the hasDraft a read returns", async () => {
    const env = events();
    await env.cms.create("events", { title: "Live" });
    const changed = await env.cms.create("events", { title: "Changed" });
    await env.cms.update("events", changed.id, { title: "Changed 2" }, { draft: true });
    await env.cms.create("events", { title: "Draft" }, { draft: true });
    const drafts = env.cms.withDrafts();
    const all = await drafts.find("events");

    for (const hasDraft of [true, false]) {
      const expected = titles(all.filter((d) => d.hasDraft === hasDraft));
      expect(titles(await drafts.find("events", { where: { hasDraft } }))).toEqual(expected);
      expect(
        titles(await drafts.find("events", { where: { hasDraft: { ne: !hasDraft } } })),
      ).toEqual(expected);
    }
    const where = { publishedAt: { ne: null }, hasDraft: true } as const;
    expect(titles(await drafts.find("events", { where }))).toEqual(["Changed 2"]);
    expect(await drafts.count("events", { where })).toBe(1);
    // A public read sees the published `Changed` with `hasDraft: true`.
    const res = await env.fetch(`${origin}/_tenon/collections/events/count?hasDraft=true`);
    expect(await res.json()).toEqual({ count: 1 });
  });

  it("sort ascending, descending and by several keys, with empty values last", async () => {
    const env = events();
    await seedEvents(env);
    const sorted = async (sort: unknown) =>
      titles(await env.client.find("events", { sort } as never));
    expect(await sorted("title")).toEqual(["Alpha", "beta", "delta", "Gamma"]);
    expect(await sorted("-title")).toEqual(["Gamma", "delta", "beta", "Alpha"]);
    expect(await sorted("views")).toEqual(["Gamma", "beta", "Alpha", "delta"]);
    expect(await sorted("-views")).toEqual(["Alpha", "Gamma", "beta", "delta"]);
    expect(await sorted(["kind", "-title"])).toEqual(["Gamma", "Alpha", "beta", "delta"]);
    expect(await sorted("createdAt")).toEqual(["Alpha", "beta", "Gamma", "delta"]);
    expect(await sorted("-createdAt")).toEqual(["delta", "Gamma", "beta", "Alpha"]);
    expect(titles(await env.cms.find("events", { sort: ["-views", "title"] }))).toEqual([
      "Alpha",
      "beta",
      "Gamma",
      "delta",
    ]);
  });

  it("page with offset and limit without overlap, also for equal sort values", async () => {
    const env = events();
    for (let i = 0; i < 7; i++) await env.cms.create("events", { title: `E${i}`, views: i % 2 });
    const all = (await env.cms.find("events", { sort: "views" })).map((d) => d.id);
    const pages: string[] = [];
    for (let offset = 0; offset < 7; offset += 3)
      for (const d of await env.client.find("events", { sort: "views", limit: 3, offset }))
        pages.push(d.id);
    expect(pages).toEqual(all);
    expect(await env.cms.find("events", { offset: 5 })).toHaveLength(2);
    expect(await env.cms.find("events", { offset: 7 })).toEqual([]);
  });

  it("count the matching documents", async () => {
    const env = events();
    await seedEvents(env);
    await env.cms.create("events", { title: "Draft", views: 3 }, { draft: true });
    expect(await env.client.count("events")).toBe(4);
    expect(await env.client.count("events", { where: { views: { gte: 2 } } })).toBe(3);
    expect(await env.cms.count("events", { where: { kind: "talk" } })).toBe(2);
    expect(await env.cms.withDrafts().count("events", { where: { views: { gte: 2 } } })).toBe(4);
    expect(await env.cms.count("events", { where: { title: { contains: "zzz" } } })).toBe(0);
  });

  it("keep the read rule's where on top of filters and counts", async () => {
    const env = events({ read: ({ user }) => !!user || { kind: "talk" } });
    await seedEvents(env);
    const where = { kind: { in: ["talk", "workshop"] }, views: { ne: 10 } } as const;
    expect(titles(await env.client.find("events", { where }))).toEqual(["Gamma"]);
    expect(await env.client.count("events", { where })).toBe(1);
    expect(await env.client.count("events")).toBe(2);
    expect(await env.cms.count("events")).toBe(4);
  });

  it("filter, sort and count a localized collection by the values a read returns", async () => {
    const { cms, client } = localized();
    const apple = await cms.create("posts", { title: "Apple", views: 1 });
    await cms.update("posts", apple.id, { title: "Zapfen" }, { locale: "de" });
    await cms.create("posts", { title: "Banana", views: 2 });
    const de = { locale: "de" } as const;

    expect(titles(await client.find("posts", { ...de, sort: "title" }))).toEqual([
      "Banana",
      "Zapfen",
    ]);
    expect(titles(await client.find("posts", { ...de, sort: "-views" }))).toEqual([
      "Banana",
      "Zapfen",
    ]);
    expect(
      titles(await client.find("posts", { ...de, where: { title: { contains: "apf" } } })),
    ).toEqual(["Zapfen"]);
    expect(
      await client.count("posts", { ...de, where: { title: { in: ["Banana", "Apple"] } } }),
    ).toBe(1);
    expect(await cms.count("posts", { ...de, fallback: false })).toBe(1);

    await cms.create("posts", { title: "Cherry" }, { draft: true });
    const drafts = cms.withDrafts();
    expect(titles(await drafts.find("posts", { ...de, where: { publishedAt: null } }))).toEqual([
      "Cherry",
    ]);
    expect(await drafts.count("posts", { ...de, where: { publishedAt: { ne: null } } })).toBe(2);
    expect(
      await drafts.count("posts", { ...de, where: { updatedAt: { gte: apple.updatedAt } } }),
    ).toBe(3);

    await cms.update("posts", apple.id, { title: "Zapfen 2" }, { locale: "de", draft: true });
    const locales: { locale: "en" | "de"; fallback?: boolean }[] = [
      de,
      { locale: "en" },
      { locale: "de", fallback: false },
    ];
    for (const loc of locales) {
      const all = await drafts.find("posts", loc);
      expect(titles(await drafts.find("posts", { ...loc, where: { hasDraft: true } }))).toEqual(
        titles(all.filter((d) => d.hasDraft)),
      );
    }
    expect(
      titles(
        await drafts.find("posts", { ...de, where: { hasDraft: true, publishedAt: { ne: null } } }),
      ),
    ).toEqual(["Zapfen 2"]);
  });

  it.each([
    [{ where: { nope: 1 } }, "nope"],
    [{ where: { seo: { eq: null } } }, "seo"],
    [{ where: { views: { foo: 1 } } }, "views"],
    [{ where: { views: { contains: "1" } } }, "views"],
    [{ where: { featured: { gt: true } } }, "featured"],
    [{ where: { featured: { in: [true] } } }, "featured"],
    [{ where: { title: { gt: "a" } } }, "title"],
    [{ where: { views: "2" } }, "views"],
    [{ where: { views: [2] } }, "views"],
    [{ where: { views: { in: 2 } } }, "views"],
    [{ where: { views: { in: [2, null] } } }, "views"],
    [{ where: { views: { notIn: 2 } } }, "views"],
    [{ where: { featured: { notIn: [true] } } }, "featured"],
    [{ where: { createdAt: { notIn: ["2026"] } } }, "createdAt"],
    [{ where: { hasDraft: null } }, "hasDraft"],
    [{ where: { hasDraft: "true" } }, "hasDraft"],
    [{ where: { hasDraft: { in: [true] } } }, "hasDraft"],
    [{ sort: "hasDraft" }, "sort"],
    [{ where: { views: { gt: null } } }, "views"],
    [{ where: { title: { contains: 5 } } }, "title"],
    [{ where: { createdAt: { gt: "nope" } } }, "createdAt"],
    [{ where: { createdAt: new Date() } }, "createdAt"],
    [{ sort: "nope" }, "sort"],
    [{ sort: "-seo" }, "sort"],
    [{ sort: "createdBy" }, "sort"],
    [{ sort: 1 }, "sort"],
    [{ offset: -1 }, "offset"],
    [{ offset: 1.5 }, "offset"],
  ])("reject %j in the local API", async (options, key) => {
    const { cms } = events();
    const error = { errors: { [key]: expect.any(String) } };
    await expect(cms.find("events", options as never)).rejects.toMatchObject(error);
    if ("where" in options)
      await expect(cms.count("events", options as never)).rejects.toMatchObject(error);
  });

  it.each([
    "?nope[eq]=1",
    "?views[foo]=1",
    "?views[gt]=abc",
    "?views[gt]=1&views[gt]=2",
    "?hasDraft=yes",
    "?title[gt]=a",
    "?views[a][b]=1",
  ])("reject the filter %s over HTTP", async (query) => {
    const { cms } = events();
    for (const path of ["/collections/events", "/collections/events/count"])
      expect((await cms.fetch(new Request(`${origin}/_tenon${path}${query}`))).status).toBe(400);
  });

  it.each(["?sort=nope", "?sort=-seo", "?offset=-1", "?offset=abc"])(
    "reject %s over HTTP",
    async (query) => {
      const { cms } = events();
      const res = await cms.fetch(new Request(`${origin}/_tenon/collections/events${query}`));
      expect(res.status).toBe(400);
    },
  );

  it("read operators, sort and offset from the query string", async () => {
    const env = events();
    await seedEvents(env);
    const get = async (query: string) =>
      titles(await (await env.fetch(`${origin}/_tenon/collections/events${query}`)).json());
    expect(await get("?views[in]=2&views[in]=10&sort=title&offset=1")).toEqual(["beta", "Gamma"]);
    expect(await get("?kind[notIn]=talk&kind[notIn]=workshop")).toEqual(["delta"]);
    expect(await get("?views[ne]=null&sort=-views,title&limit=1")).toEqual(["Alpha"]);
    expect(await get("?title[contains]=null")).toEqual([]);
    expect(await get("?views[gt]=")).toHaveLength(4);
    const count = await env.fetch(`${origin}/_tenon/collections/events/count?kind=talk`);
    expect(await count.json()).toEqual({ count: 2 });
  });

  it("type operators by field type", () => {
    const { cms, client } = events();
    () => {
      cms.find("events", { where: { views: { gte: 1, in: [1, 2] }, title: { contains: "a" } } });
      cms.find("events", { where: { publishedAt: { ne: null }, createdAt: { gte: "2026" } } });
      cms.find("events", { sort: ["-day", "title", "createdAt"], limit: 10, offset: 20 });
      client.count("events", { where: { kind: { in: ["talk"] } } });
      client.find("events", { where: { kind: { notIn: ["talk"] }, hasDraft: true } });
      // @ts-expect-error `hasDraft` is a boolean
      cms.find("events", { where: { hasDraft: null } });
      // @ts-expect-error `contains` is for text fields
      cms.find("events", { where: { views: { contains: "1" } } });
      // @ts-expect-error ranges are for numbers and dates
      client.find("events", { where: { title: { gt: "a" } } });
      // @ts-expect-error `views` holds numbers
      cms.count("events", { where: { views: { in: ["1"] } } });
      // @ts-expect-error a group is not sortable
      client.find("events", { sort: "seo" });
      // @ts-expect-error `createdBy` is not sortable
      cms.find("events", { sort: ["-createdBy"] });
    };
  });
});

describe("errors", () => {
  const post = (path: string, body: string) =>
    cms.fetch(
      new Request(`${origin}/_tenon${path}`, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body,
      }),
    );

  it("answer every error with a message", async () => {
    const res = await cms.fetch(new Request(`${origin}/_tenon/schema`));
    expect([res.status, await res.json()]).toEqual([401, { message: "Unauthorized" }]);
    const filter = await cms.fetch(new Request(`${origin}/_tenon/collections/posts?nope=1`));
    expect([filter.status, await filter.json()]).toEqual([400, { message: "Invalid filter" }]);
    const missing = await cms.fetch(new Request(`${origin}/_tenon/collections/nope`));
    expect([missing.status, await missing.json()]).toEqual([404, { message: "Not Found" }]);
    await client.signUp(admin);
    const malformed = await fetchWithSession("/collections/posts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"title":',
    });
    expect([malformed.status, await malformed.json()]).toEqual([
      400,
      { message: expect.any(String), errors: { "": expect.any(String) } },
    ]);
  });

  it("send nav and description in /schema", async () => {
    const nav = { display: "settings", group: "Blog", icon: "newspaper", order: 5 } as const;
    const inst = defineCms({
      collections: {
        posts: {
          description: "All posts",
          nav,
          fields: {
            title: {
              type: "text",
              description: { clientRef: "./posts.client.ts#titleDescription" },
            },
          },
        },
      },
      globals: { footer: { description: "Footer", nav, fields: { text: { type: "text" } } } },
      database: testDatabase(),
      secret: "x".repeat(32),
      media: false,
    });
    const s = setup(inst);
    await s.client.signUp(admin);
    const res = await s.fetch(`${origin}/_tenon/schema`);
    const body = await res.json();
    expect(body.collections.posts).toMatchObject({ description: "All posts", nav });
    expect(body.collections.posts.fields.title.description).toEqual({
      clientRef: "./posts.client.ts#titleDescription",
    });
    expect(body.globals.footer).toMatchObject({ description: "Footer", nav });
  });

  it("reject invalid sign-up data", async () => {
    expect(await status(client.signUp({ ...admin, email: "not-an-email" }))).toBe(400);
    expect(await status(client.signUp({ ...admin, password: "short" }))).toBe(400);
    expect((await post("/auth/sign-up/email", "{")).status).toBe(400);
  });

  it("reject a forged session cookie", async () => {
    const res = await cms.fetch(
      new Request(`${origin}/_tenon/schema`, {
        headers: { origin, cookie: "better-auth.session_token=forged.value" },
      }),
    );
    expect(res.status).toBe(401);
  });

  it("reject writes to unknown names or documents with 404, and invalid data with 400", async () => {
    await client.signUp(admin);
    expect(await status(client.create("pages" as never, { title: "Hi" } as never))).toBe(404);
    expect(await status(client.setGlobal("nope" as never, {} as never))).toBe(404);
    expect(await status(client.update("posts", "missing", { title: "Hi" }))).toBe(404);
    expect(await status(client.setGlobal("site", { name: 1 } as never))).toBe(400);
    const { id } = await client.create("posts", { title: "Hi" });
    expect(await status(client.update("posts", id, { title: "" }))).toBe(400);
    expect(await client.findById("posts", id)).toMatchObject({ title: "Hi" });
  });

  it("reject an unknown collection in every method", async () => {
    const { id } = await cms.create("posts", { title: "Hi" });
    const unknown = /Unknown collection "other"/;
    await expect(cms.findById("other" as never, id)).rejects.toThrow(unknown);
    await expect(cms.update("other" as never, id, {})).rejects.toThrow(unknown);
    await expect(cms.delete("other" as never, id)).rejects.toThrow(unknown);
    expect(await cms.findById("posts", id)).toBeDefined();
  });

  it("list every missing or invalid option in one error at startup", () => {
    const missing = undefined as unknown as string;
    const start = () =>
      defineCms({
        ...base,
        secret: "short",
        database: libsql(missing),
        media: {
          storage: s3({
            bucket: missing,
            region: "auto",
            accessKeyId: missing,
            secretAccessKey: "",
          }),
        },
      });

    expect(start).toThrow("`secret` MUST be at least 32 characters");
    expect(start).toThrow("`database`: the URL is missing");
    expect(start).toThrow("`media.storage`: `bucket` is missing");
    expect(start).toThrow("`media.storage`: `accessKeyId` is missing");
    expect(start).toThrow("`media.storage`: `secretAccessKey` is missing");
  });

  it("reject unknown options at the type level", () => {
    // @ts-expect-error `globalz` is not an option
    defineCms({ collections: {}, globalz: {}, database: testDatabase(), secret: base.secret });
  });
});

describe("database", () => {
  it("runs on a host-given Kysely dialect", async () => {
    const cms = defineCms({
      ...base,
      database: { dialect: libsqlDialect({ url: ":memory:" }) },
    });
    await cms.create("posts", { title: "A" });
    expect((await cms.find("posts")).map((p) => p.title)).toEqual(["A"]);
  });

  it("gives each copy of an instance its own database", async () => {
    const memory = () => ({ dialect: libsqlDialect({ url: ":memory:" }) });
    const cms = defineCms({ ...base, database: durableObject() });
    const a = withDatabase(cms, memory());
    const b = withDatabase(cms, memory());
    await a.create("posts", { title: "A" });
    expect((await a.find("posts")).map((p) => p.title)).toEqual(["A"]);
    expect(await b.find("posts")).toEqual([]);
    await expect(cms.find("posts")).rejects.toThrow("runs inside its Durable Object");
  });

  it("connects again after a failed connect", async () => {
    const dialect = libsqlDialect({ url: ":memory:" });
    let failures = 1;
    const createDriver = dialect.createDriver.bind(dialect);
    dialect.createDriver = () => {
      if (failures-- > 0) throw new Error("connect failed");
      return createDriver();
    };
    const cms = defineCms({ ...base, database: { dialect } });
    await expect(cms.find("posts")).rejects.toThrow("connect failed");
    expect(await cms.find("posts")).toEqual([]);
  });
});

it("DocumentOf and GlobalOf type a read like the client returns it", async () => {
  await cms.create("posts", { title: "A" });
  const options = { where: { title: "A" }, select: { title: true } } as const;
  const post = await client.findOne("posts", options);
  expectTypeOf(post!).toEqualTypeOf<DocumentOf<"posts", typeof options, Env["cms"]>>();
  expectTypeOf(post!).not.toEqualTypeOf<DocumentOf<"posts", {}, Env["cms"]>>();
  const general = await client.getGlobal("general");
  expectTypeOf(general).toEqualTypeOf<GlobalOf<"general", {}, Env["cms"]>>();
  expect(post).toMatchObject({ title: "A" });
});
