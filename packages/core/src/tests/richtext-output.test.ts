import { Node } from "@tiptap/core";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { clientRef } from "../admin/config.ts";
import { defineCms, type RichtextDocument, ValidationError } from "../index.ts";
import { base, setup, testDb } from "./setup.ts";

const doc = (text: string, marks?: RichtextDocument["marks"]): RichtextDocument => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text, ...(marks && { marks }) }] }],
});
const linkTo = (id: string) =>
  doc("Read more", [{ type: "link", attrs: { reference: { collection: "pages", id } } }]);

const collections = {
  pages: {
    permalink: "/{slug}",
    fields: { slug: { type: "slug" }, intro: { type: "richtext" } },
  },
  articles: {
    fields: {
      title: { type: "text" },
      body: { type: "richtext" },
      page: { type: "relation", collection: "pages" },
      seo: { type: "group", fields: { note: { type: "richtext" } } },
      steps: { type: "array", fields: { text: { type: "richtext" } } },
      blocks: {
        type: "blocks",
        blocks: {
          text: { fields: { body: { type: "richtext" } } },
          code: { fields: { source: { type: "text" } } },
        },
      },
    },
  },
} as const;

const make = () =>
  defineCms({
    ...base,
    media: false,
    settings: false,
    collections,
    globals: { footer: { fields: { text: { type: "richtext" } } } },
  });

describe("rich text in reads", () => {
  it("is HTML by default, at every level of a document", async () => {
    const cms = make();
    const page = await cms.create("pages", { slug: "about", intro: doc("Intro") });
    const { id } = await cms.create("articles", {
      body: doc("Hello <world>"),
      page: page.id,
      seo: { note: doc("Note") },
      steps: [{ text: doc("Step") }],
      blocks: [
        { blockType: "text", body: doc("Block") },
        { blockType: "code", source: "x" },
      ],
    });

    const read = (await cms.findById("articles", id))!;

    expect(read.body).toBe("<p>Hello &lt;world&gt;</p>");
    expect(read.page?.intro).toBe("<p>Intro</p>");
    expect(read.seo?.note).toBe("<p>Note</p>");
    expect(read.steps?.[0].text).toBe("<p>Step</p>");
    expect(read.blocks).toMatchObject([
      { blockType: "text", body: "<p>Block</p>" },
      { blockType: "code", source: "x" },
    ]);
  });

  it("is HTML in globals, and stays empty without a value", async () => {
    const cms = make();
    expect((await cms.getGlobal("footer")).text).toBeUndefined();

    await cms.setGlobal("footer", { text: doc("Footer") });
    expect((await cms.getGlobal("footer")).text).toBe("<p>Footer</p>");

    await cms.setGlobal("footer", { text: null });
    expect((await cms.getGlobal("footer")).text ?? null).toBeNull();
  });

  it("is the stored JSON with `richtext: 'json'`", async () => {
    const cms = make();
    const { id } = await cms.create("articles", { body: doc("Hello") });

    const read = await cms.findById("articles", id, { richtext: "json" });

    expect(read!.body).toEqual(doc("Hello"));
    expectTypeOf(read!.body).toEqualTypeOf<RichtextDocument | null | undefined>();
  });

  it("follows the `output` of the config, which a read can override", async () => {
    const cms = defineCms({
      ...base,
      media: false,
      settings: false,
      collections,
      richtext: { output: "json" },
    });
    const { id } = await cms.create("articles", { body: doc("Hello") });

    expect((await cms.findById("articles", id))!.body).toEqual(doc("Hello"));
    expect((await cms.findById("articles", id, { richtext: "html" }))!.body).toBe("<p>Hello</p>");
  });

  it("rejects an unknown `output` in the config", () => {
    expect(() => defineCms({ ...base, richtext: { output: "markdown" as "html" } })).toThrow(
      /richtext\.output/,
    );
  });

  it("resolves links in HTML, also when the read does not populate", async () => {
    const cms = make();
    const page = await cms.create("pages", { slug: "about" });
    const { id } = await cms.create("articles", { body: linkTo(page.id) });

    const reads = [
      await cms.findById("articles", id),
      await cms.findById("articles", id, { populate: false }),
      await cms.findById("articles", id, { populate: { page: true } }),
    ];

    for (const read of reads) expect(read!.body).toContain('href="/about"');
  });

  it("gives `afterRead` hooks the JSON and renders what they return", async () => {
    const seen: unknown[] = [];
    const cms = defineCms({
      ...base,
      media: false,
      settings: false,
      collections: {
        articles: {
          fields: { body: { type: "richtext" } },
          hooks: {
            afterRead: [
              ({ docs }) => {
                seen.push(...docs.map((article) => article.body));
                return docs.map((article) => ({ ...article, body: doc("From the hook") }));
              },
            ],
          },
        },
      },
    });
    const { id } = await cms.create("articles", { body: doc("Hello") });

    expect((await cms.findById("articles", id))!.body).toBe("<p>From the hook</p>");
    expect(seen).toContainEqual(doc("Hello"));
  });

  it("renders custom extensions", async () => {
    const Notice = Node.create({
      name: "notice",
      group: "block",
      content: "inline*",
      renderHTML: () => ["aside", 0],
    });
    const { database } = testDb();
    const options = {
      ...base,
      database,
      media: false,
      settings: false,
      collections: { articles: { fields: { body: { type: "richtext" } } } },
    } as const;
    const cms = defineCms({
      ...options,
      richtext: { extensions: { notice: { schema: Notice, client: clientRef("./notice.ts") } } },
    });
    const body = {
      type: "doc",
      content: [{ type: "notice", content: [{ type: "text", text: "Hi" }] }],
    };
    const { id } = await cms.create("articles", { body });
    await cms.create("articles", { body: doc("Fine") });

    expect((await cms.findById("articles", id))!.body).toBe("<aside>Hi</aside>");

    // Without the extension, its text cannot render. The other documents of a list still do.
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const without = defineCms(options);
    const bodies = (await without.find("articles")).map((article) => article.body);
    errors.mockRestore();

    expect(bodies.toSorted()).toEqual(["", "<p>Fine</p>"]);
  });

  it("stays JSON in the result of a write", async () => {
    const created = await make().create("articles", { body: doc("Hello") });
    expect(created.body).toEqual(doc("Hello"));
  });

  it("rejects HTML in a write and names the way to read JSON", async () => {
    const cms = make();
    const { id } = await cms.create("articles", { body: doc("Hello") });
    const read = await cms.findById("articles", id);

    const write = cms.update("articles", id, { body: read!.body });

    await expect(write).rejects.toBeInstanceOf(ValidationError);
    await expect(write).rejects.toMatchObject({
      errors: { body: expect.stringContaining('richtext: "json"') },
    });
  });
});

describe("rich text over HTTP", () => {
  it("takes `?richtext=` and rejects an unknown value", async () => {
    const cms = make();
    const { client } = setup(cms);
    const { id } = await cms.create("articles", { body: doc("Hello") });

    expect((await client.findById("articles", id)).body).toBe("<p>Hello</p>");
    expect((await client.findById("articles", id, { richtext: "json" })).body).toEqual(
      doc("Hello"),
    );
    expect((await client.find("articles", { richtext: "json" }))[0].body).toEqual(doc("Hello"));

    const bad = await cms.fetch(
      new Request(`http://localhost/_tenon/collections/articles/${id}?richtext=markdown`),
    );
    expect(bad.status).toBe(400);
  });

  it("gives another `ETag` when the default changes", async () => {
    const { database } = testDb();
    const options = { ...base, database, media: false, settings: false, collections } as const;
    const request = () => new Request("http://localhost/_tenon/collections/articles");
    vi.useFakeTimers({ now: 0, toFake: ["Date"] });

    const html = await defineCms({ ...options, cache: { maxAge: 60 } }).fetch(request());
    const json = await defineCms({
      ...options,
      cache: { maxAge: 60 },
      richtext: { output: "json" },
    }).fetch(request());
    vi.useRealTimers();

    expect(html.headers.get("etag")).toBeTruthy();
    expect(json.headers.get("etag")).not.toBe(html.headers.get("etag"));
  });
});

it("types rich text reads by the option, then the config", () => {
  const html = make();
  const json = defineCms({ ...base, collections, richtext: { output: "json" } });
  type Article<C, O = {}> = C extends { findById: Function }
    ? import("../client/types/index.ts").DocumentOf<"articles", O, C & typeof html>
    : never;

  expectTypeOf<Article<typeof html>["body"]>().toEqualTypeOf<string | null | undefined>();
  expectTypeOf<Article<typeof html, { richtext: "json" }>["body"]>().toEqualTypeOf<
    RichtextDocument | null | undefined
  >();

  const reads = () => ({
    html: html.find("articles"),
    json: json.find("articles"),
    overridden: json.find("articles", { richtext: "html" }),
    // @ts-expect-error An unknown output.
    unknown: html.find("articles", { richtext: "markdown" }),
  });
  type Reads = { [K in keyof ReturnType<typeof reads>]: Awaited<ReturnType<typeof reads>[K]> };
  expectTypeOf<Reads["html"][number]["body"]>().toEqualTypeOf<string | null | undefined>();
  expectTypeOf<NonNullable<Reads["html"][number]["page"]>["intro"]>().toEqualTypeOf<
    string | null | undefined
  >();
  expectTypeOf<Reads["json"][number]["body"]>().toEqualTypeOf<
    RichtextDocument | null | undefined
  >();
  expectTypeOf<Reads["overridden"][number]["body"]>().toEqualTypeOf<string | null | undefined>();
});
