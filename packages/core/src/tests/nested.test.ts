import { describe, expect, it } from "vitest";
import { CmsError } from "../client/index.ts";
import { defineCms, type LocalApi } from "../index.ts";
import { ConflictError, ValidationError } from "../errors.ts";
import { pagesPreset } from "../presets/index.ts";
import { admin, base, fastAuth, localized, origin, setup, testDatabase, testDb } from "./setup.ts";

const parent = { type: "relation", collection: "events", onDelete: "restrict" } as const;

const make = () =>
  defineCms({
    collections: {
      events: {
        nested: { parent: "parent", itemLabels: { singular: "Session", plural: "Sessions" } },
        fields: { title: { type: "text", required: true }, parent },
      },
      posts: { fields: { title: { type: "text" } } },
    },
    media: false,
    settings: false,
    database: testDatabase(),
    secret: "x".repeat(32),
    auth: fastAuth,
  });

const sectionFields = {
  title: { type: "text", required: true },
  parent: { type: "relation", collection: "sections", onDelete: "restrict" },
} as const;

// A localized `sections` with English and German. `fallback`: whether the site shows English for missing German.
const sections = (extra: object = {}, fallback = true) => {
  const { cms, ...rest } = localized({
    localization: { locales: ["en", "de"], defaultLocale: "en", fallback },
    collections: {
      sections: {
        localized: true,
        nested: { parent: "parent" },
        fields: sectionFields,
        ...extra,
      },
    },
  });
  return { cms: cms as unknown as LocalApi, ...rest };
};

describe("nested option", () => {
  const define = (events: object) => () =>
    defineCms({ ...base, collections: { ...base.collections, events } } as never);

  it.each([
    ["an unknown field", { nested: { parent: "nope" }, fields: {} }, /unknown parent field "nope"/],
    [
      "a field that is not a relation",
      { nested: { parent: "title" }, fields: { title: { type: "text" } } },
      /parent field "events.title" is a text field, not a relation/,
    ],
    [
      "a relation to another collection",
      { nested: { parent: "parent" }, fields: { parent: { ...parent, collection: "posts" } } },
      /parent field "events.parent" MUST point to "events"/,
    ],
    [
      "a relation with many ids",
      { nested: { parent: "parent" }, fields: { parent: { ...parent, many: true } } },
      /parent field "events.parent" MUST hold one id/,
    ],
    [
      "a relation without onDelete restrict",
      { nested: { parent: "parent" }, fields: { parent: { ...parent, onDelete: "set-null" } } },
      /parent field "events.parent" MUST set onDelete: "restrict"/,
    ],
    [
      "a required relation",
      { nested: { parent: "parent" }, fields: { parent: { ...parent, required: true } } },
      /parent field "events.parent" MUST NOT be required/,
    ],
    ...[1, 2.5, Infinity, "3"].map((maxDepth): [string, object, RegExp] => [
      `a maxDepth of ${maxDepth}`,
      { nested: { parent: "parent", maxDepth }, fields: { parent } },
      /"events" MUST set nested.maxDepth to a whole number of 2 or more/,
    ]),
  ])("throws at startup for %s", (_, events, message) => {
    expect(define(events)).toThrow(message);
  });

  it("sends the parent field and the labels in /schema", async () => {
    const { client } = setup(make());
    await client.signUp(admin);

    expect((await client.getSchema()).collections?.events).toMatchObject({
      nested: { parent: "parent", itemLabels: { singular: "Session", plural: "Sessions" } },
    });
  });

  it("is set by the pages preset", () => {
    const { collections } = pagesPreset();
    expect(collections.pages).toMatchObject({
      nested: { parent: "parent", itemLabels: { singular: { en: "subpage" } } },
    });
  });

  it("keeps the preset's parent field and labels next to a maxDepth", () => {
    const { collections } = pagesPreset({ nested: { maxDepth: 3 } });
    expect(collections.pages).toMatchObject({
      nested: { parent: "parent", maxDepth: 3, itemLabels: { singular: { en: "subpage" } } },
    });
  });
});

describe("deletes in a nested collection", () => {
  it("rejects a parent set to null or deleted with its document, and says why", () => {
    for (const onDelete of ["set-null", "cascade", undefined] as const)
      expect(() =>
        defineCms({
          ...base,
          presets: [
            pagesPreset({
              fields: { parent: { type: "relation", collection: "pages", onDelete } },
            }),
          ],
        } as never),
      ).toThrow(/"pages.parent" MUST set onDelete: "restrict", so .* cannot be deleted/);
  });

  it("keeps a document with nested documents, drafts and broken links allowed included", async () => {
    const cms = make();
    const conference = await cms.create("events", { title: "Conference" });
    const day = await cms.create(
      "events",
      { title: "Day", parent: conference.id },
      { draft: true },
    );

    await expect(cms.delete("events", conference.id)).rejects.toThrow(ConflictError);
    await expect(cms.delete("events", conference.id, { allowBrokenLinks: true })).rejects.toThrow(
      ConflictError,
    );
    expect(await cms.findById("events", conference.id)).toBeDefined();

    await cms.delete("events", day.id);
    await cms.delete("events", conference.id);
    expect(await cms.findById("events", conference.id)).toBeUndefined();
  });

  it("keeps a never-published document with nested documents when its draft is discarded", async () => {
    const cms = make();
    const conference = await cms.create("events", { title: "Conference" }, { draft: true });
    await cms.create("events", { title: "Day", parent: conference.id }, { draft: true });

    await expect(cms.discard("events", conference.id)).rejects.toThrow(ConflictError);
    expect(await cms.withDrafts().findById("events", conference.id)).toBeDefined();
  });

  it("keeps a document that holds nested documents in another language only", async () => {
    const cms = sections().cms;
    const about = await cms.create("sections", { title: "About" });
    const team = await cms.create("sections", { title: "Team" });
    await cms.update("sections", team.id, { title: "Team", parent: about.id }, { locale: "de" });

    await expect(cms.delete("sections", about.id)).rejects.toThrow(ConflictError);
  });

  it("answers 409 over HTTP, and fails only that document in a bulk delete", async () => {
    const cms = make();
    const conference = await cms.create("events", { title: "Conference" });
    const meetup = await cms.create("events", { title: "Meetup" });
    await cms.create("events", { title: "Day", parent: conference.id });
    const { client } = setup(cms);
    await client.signUp(admin);

    await expect(client.delete("events", conference.id)).rejects.toMatchObject({ status: 409 });
    const result = await client.bulk("events", "delete", [conference.id, meetup.id]);
    expect(result.done).toEqual([meetup.id]);
    expect(result.failed).toMatchObject([{ id: conference.id, status: 409 }]);
  });
});

describe("countNested", () => {
  async function tree() {
    const cms = make();
    const conference = await cms.create("events", { title: "Conference" });
    const day1 = await cms.create("events", { title: "Day 1", parent: conference.id });
    await cms.create("events", { title: "Day 2", parent: conference.id });
    await cms.create("events", { title: "Keynote", parent: day1.id });
    const meetup = await cms.create("events", { title: "Meetup" });
    return { cms, conference, day1, meetup };
  }

  it("counts the direct nested items of each id, with 0 for an id without any", async () => {
    const { cms, conference, day1, meetup } = await tree();

    expect(await cms.countNested("events", [conference.id, day1.id, meetup.id, "unknown"])).toEqual(
      { [conference.id]: 2, [day1.id]: 1, [meetup.id]: 0, unknown: 0 },
    );
  });

  it("returns an empty record for no ids", async () => {
    const { cms } = await tree();
    expect(await cms.countNested("events", [])).toEqual({});
  });

  it("counts only what the caller's reads would find", async () => {
    const { cms, conference } = await tree();
    await cms.create("events", { title: "Draft day", parent: conference.id }, { draft: true });
    const { client } = setup(cms);

    expect(await client.countNested("events", [conference.id])).toEqual({ [conference.id]: 2 });
    expect(await cms.withDrafts().countNested("events", [conference.id])).toEqual({
      [conference.id]: 3,
    });
  });

  it("narrows the counted documents with a `where`", async () => {
    const { cms, conference } = await tree();

    expect(await cms.countNested("events", [conference.id], { where: { title: "Day 1" } })).toEqual(
      { [conference.id]: 1 },
    );
  });

  it("counts under the read rule of the caller", async () => {
    const rule = (read: object | (() => boolean)) =>
      defineCms({
        ...base,
        collections: {
          events: {
            access: { read },
            nested: { parent: "parent" },
            fields: { title: { type: "text", required: true }, parent },
          },
        },
      } as never) as unknown as LocalApi & { as: (user: null) => LocalApi };
    const some = rule(() => ({ title: "Open" }) as never);
    const top = await some.create("events", { title: "Top" });
    await some.create("events", { title: "Open", parent: top.id });
    await some.create("events", { title: "Secret", parent: top.id });
    expect(await setup(some as never).client.countNested("events" as never, [top.id])).toEqual({
      [top.id]: 1,
    });

    const none = setup(rule(() => false) as never).client;
    await expect(none.countNested("events" as never, ["x"])).rejects.toBeInstanceOf(CmsError);
  });

  it("runs the operation hooks with the ids and the counts", async () => {
    const seen: unknown[] = [];
    const cms = defineCms({
      ...base,
      collections: {
        events: {
          nested: { parent: "parent" },
          fields: { title: { type: "text" }, parent },
          hooks: {
            beforeOperation: [
              ({ operation, args }: any) => {
                if (operation === "countNested") seen.push(args.ids);
              },
            ],
            afterOperation: [
              ({ operation, result }: any) => {
                if (operation === "countNested") seen.push(result);
              },
            ],
          },
        },
      },
    } as never) as unknown as LocalApi;

    await cms.countNested("events", ["a"]);

    expect(seen).toEqual([["a"], { a: 0 }]);
  });

  it("rejects ids that are no list of texts", async () => {
    const { cms } = await tree();
    await expect(cms.countNested("events", [1] as never)).rejects.toThrow(ValidationError);
    await expect(cms.countNested("events", "a" as never)).rejects.toThrow(ValidationError);
  });

  it("rejects a collection without the nested option", async () => {
    const { cms } = await tree();
    // @ts-expect-error `posts` is not nested.
    await expect(cms.countNested("posts", ["x"])).rejects.toThrow(ValidationError);
  });

  it("answers 400 over HTTP for a collection without the nested option or too many ids", async () => {
    const { cms } = await tree();
    const { client, fetch } = setup(cms);

    // @ts-expect-error `posts` is not nested.
    await expect(client.countNested("posts", ["x"])).rejects.toBeInstanceOf(CmsError);
    const ids = Array.from({ length: 101 }, (_, i) => `id=${i}`).join("&");
    const res = await fetch(`${origin}/_tenon/collections/events/nested-counts?${ids}`);
    expect(res.status).toBe(400);
  });

  it("answers 400 over HTTP for no ids or an unknown language, and the client asks for none", async () => {
    const { fetch, client } = setup(sections().cms as never);
    const status = async (query: string) =>
      (await fetch(`${origin}/_tenon/collections/sections/nested-counts${query}`)).status;

    expect(await status("")).toBe(400);
    expect(await status("?id=a&locale=xx")).toBe(400);
    expect(await status("?id=a&locale=de")).toBe(200);
    expect(await client.countNested("sections" as never, [])).toEqual({});
  });

  it("counts by the parent a read in the locale returns, with fallback", async () => {
    const { cms } = sections();
    const about = await cms.create("sections", { title: "About" });
    const jobs = await cms.create("sections", { title: "Jobs" });
    const team = await cms.create("sections", { title: "Team", parent: about.id });
    await cms.create("sections", { title: "History", parent: about.id });
    // In German, "Team" sits under "Jobs". "History" has no German version, so it falls back.
    await cms.update("sections", team.id, { title: "Team", parent: jobs.id }, { locale: "de" });

    const ids = [about.id, jobs.id];
    expect(await cms.countNested("sections", ids)).toEqual({ [about.id]: 2, [jobs.id]: 0 });
    expect(await cms.countNested("sections", ids, { locale: "de" })).toEqual({
      [about.id]: 1,
      [jobs.id]: 1,
    });
    expect(await cms.countNested("sections", ids, { locale: "de", fallback: false })).toEqual({
      [about.id]: 0,
      [jobs.id]: 1,
    });
    const shown = await cms.find("sections", { where: { parent: about.id }, locale: "de" });
    expect(shown.map((d) => d.title)).toEqual(["History"]);
  });
});

describe("custom order in levels", () => {
  const ordered = () =>
    defineCms({
      collections: {
        sections: {
          orderable: true,
          nested: { parent: "parent" },
          fields: {
            title: { type: "text", required: true },
            parent: { type: "relation", collection: "sections", onDelete: "restrict" },
          },
        },
      },
      media: false,
      settings: false,
      database: testDatabase(),
      secret: "x".repeat(32),
      auth: fastAuth,
    });

  // `A` holds `A1` to `A3`, `B` holds `B1` and `B2`. New documents come first, so each level starts newest first.
  async function tree() {
    const cms = ordered();
    const ids: Record<string, string> = {};
    const add = async (title: string, parent?: string) =>
      (ids[title] = (await cms.create("sections", { title, parent: parent && ids[parent] })).id);
    for (const top of ["A", "B"]) await add(top);
    for (const child of ["A1", "A2", "A3"]) await add(child, "A");
    for (const child of ["B1", "B2"]) await add(child, "B");
    return { cms, ids };
  }

  const titles = async (cms: ReturnType<typeof ordered>, parent: string | null) =>
    (await cms.find("sections", { where: { parent } })).map((d) => d.title);

  it("orders the documents of a level among themselves and leaves other levels in their order", async () => {
    const { cms, ids } = await tree();

    await cms.reorder("sections", ids.A1!, { before: ids.A3! });
    await cms.reorder("sections", ids.A2!, { after: ids.A1! });

    expect(await titles(cms, ids.A!)).toEqual(["A1", "A2", "A3"]);
    expect(await titles(cms, ids.B!)).toEqual(["B2", "B1"]);
    expect(await titles(cms, null)).toEqual(["B", "A"]);
  });

  it("rejects a neighbour from another level", async () => {
    const { cms, ids } = await tree();

    await expect(cms.reorder("sections", ids.A1!, { before: ids.B1! })).rejects.toThrow(
      ValidationError,
    );
    await expect(cms.reorder("sections", ids.A1!, { after: ids.A! })).rejects.toThrow(
      ValidationError,
    );
  });

  it("answers 400 over HTTP for a neighbour from another level", async () => {
    const { cms, ids } = await tree();
    const { client } = setup(cms);
    await client.signUp(admin);

    await expect(client.reorder("sections", ids.A1!, { before: ids.B1! })).rejects.toMatchObject({
      status: 400,
    });
  });

  it("replaces the custom order of the moved document's level only, with a sort", async () => {
    const { cms, ids } = await tree();
    await cms.reorder("sections", ids.B1!, { after: ids.B2! });
    await cms.reorder("sections", ids.A!, { before: ids.B! });

    await cms.reorder("sections", ids.A3!, { before: ids.A1! }, { sort: "title" });

    expect(await titles(cms, ids.A!)).toEqual(["A3", "A1", "A2"]);
    expect(await titles(cms, ids.B!)).toEqual(["B2", "B1"]);
    expect(await titles(cms, null)).toEqual(["A", "B"]);
  });

  it("puts a document that moves to another parent last in its new level", async () => {
    const { cms, ids } = await tree();
    await cms.reorder("sections", ids.A1!, { before: ids.A3! });

    await cms.update("sections", ids.B1!, { title: "B1", parent: ids.A! });

    expect(await titles(cms, ids.A!)).toEqual(["A1", "A3", "A2", "B1"]);
  });

  it("puts a document that a draft moves last in its new level", async () => {
    const { cms, ids } = await tree();
    await cms.reorder("sections", ids.A1!, { before: ids.A3! });

    await cms.update("sections", ids.B2!, { title: "B2", parent: ids.A! }, { draft: true });

    const level = await cms.withDrafts().find("sections", { where: { parent: ids.A! } });
    expect(level.map((d) => d.title)).toEqual(["A1", "A3", "A2", "B2"]);
  });

  it("places nothing when a document moves before any custom order exists", async () => {
    const { cms, ids } = await tree();

    await cms.update("sections", ids.B1!, { title: "B1", parent: ids.A! });

    expect(await cms.count("sections", { where: { custom: { ne: null } } })).toBe(0);
  });

  it("checks the level in the language of the move, with the default language for an untranslated document", async () => {
    const { cms } = sections({ orderable: true });
    const about = await cms.create("sections", { title: "About" });
    const jobs = await cms.create("sections", { title: "Jobs" });
    const team = await cms.create("sections", { title: "Team", parent: about.id });
    const history = await cms.create("sections", { title: "History", parent: about.id });
    // In German, "Team" sits under "Jobs". "History" has no German version, so it stays under "About".
    await cms.update("sections", team.id, { title: "Team", parent: jobs.id }, { locale: "de" });

    expect(await cms.reorder("sections", team.id, { before: history.id })).toBe(true);
    await expect(
      cms.reorder("sections", team.id, { before: history.id }, { locale: "de" }),
    ).rejects.toThrow(ValidationError);
  });

  // `About` holds `Team`, `History` and `Jobs` in that custom order, in English only.
  async function english() {
    const { cms } = sections({ orderable: true });
    const about = await cms.create("sections", { title: "About" });
    const other = await cms.create("sections", { title: "Other" });
    const jobs = await cms.create("sections", { title: "Jobs", parent: about.id });
    const history = await cms.create("sections", { title: "History", parent: about.id });
    const team = await cms.create("sections", { title: "Team", parent: about.id });
    await cms.reorder("sections", team.id, { before: history.id });
    const level = async (parent: string, options: object = {}) =>
      (await cms.find("sections", { where: { parent }, ...options })).map((d) => d.title);
    expect(await level(about.id)).toEqual(["Team", "History", "Jobs"]);
    return { cms, about, other, jobs, history, team, level };
  }

  it.each([
    ["saved with the same parent", { draft: false }],
    ["drafted with the same parent", { draft: true }],
  ])("keeps the place of a document whose first translation is %s", async (_, options) => {
    const { cms, about, team, level } = await english();

    await cms.update(
      "sections",
      team.id,
      { title: "Team", parent: about.id },
      { locale: "de", ...options },
    );

    expect(await level(about.id)).toEqual(["Team", "History", "Jobs"]);
  });

  it("keeps the place of a document whose first translation names no parent", async () => {
    const { cms, about, team, level } = await english();

    await cms.update("sections", team.id, { title: "Team" }, { locale: "de" });

    expect(await level(about.id)).toEqual(["Team", "History", "Jobs"]);
  });

  it("keeps the place of a document whose language is copied", async () => {
    const { cms, about, team, level } = await english();

    await cms.copyLocale("sections", team.id, { from: "en", to: "de" });

    expect(await level(about.id)).toEqual(["Team", "History", "Jobs"]);
  });

  it("puts a document last whose translation names another parent", async () => {
    const { cms, other, history, team, level } = await english();
    await cms.update(
      "sections",
      history.id,
      { title: "History", parent: other.id },
      { locale: "de" },
    );

    await cms.update("sections", team.id, { title: "Team", parent: other.id }, { locale: "de" });

    expect(await level(other.id, { locale: "de" })).toEqual(["History", "Team"]);
  });

  it("changes the content version when a draft moves a document, because the live order changes", async () => {
    const { cms, ids } = await tree();
    await cms.reorder("sections", ids.A1!, { before: ids.A3! });
    const { fetch } = setup(cms);
    const version = async () => (await fetch(`${origin}/_tenon/content-version`)).text();
    const before = await version();

    await cms.update("sections", ids.A1!, { title: "A1!" }, { draft: true });
    expect(await version()).toBe(before);

    await cms.update("sections", ids.A1!, { title: "A1", parent: ids.B! }, { draft: true });
    expect(await version()).not.toBe(before);
  });
});

describe("the parent of a document", () => {
  const de = { locale: "de" };

  // "Team" sits inside "About". Both are published in English only.
  async function english(options: object = {}, fallback = false) {
    const { cms, ...rest } = sections(options, fallback);
    const about = await cms.create("sections", { title: "About" });
    const team = await cms.create("sections", { title: "Team", parent: about.id });
    return { cms, about, team, ...rest };
  }

  it.each([
    ["saved", {}],
    ["drafted", { draft: true }],
  ])("is taken over from the default language by a first translation that is %s", async (_, o) => {
    const { cms, about, team } = await english();
    await cms.update("sections", about.id, { title: "Über uns" }, de);

    const saved = await cms.update("sections", team.id, { title: "Mannschaft" }, { ...de, ...o });

    expect(saved!.parent).toBe(about.id);
  });

  it("stays empty in a first translation that names none on purpose", async () => {
    const { cms, team } = await english();

    const saved = await cms.update("sections", team.id, { title: "Team", parent: null }, de);

    expect(saved!.parent ?? null).toBeNull();
  });

  it.each([
    ["draft", { title: "T" }, "Save the parent first"],
    ["save", { title: "T" }, "Publish the parent first"],
    ["copy", undefined, "Save the parent first"],
  ])(
    "needs a version in the language before a first translation by a %s",
    async (by, data, text) => {
      const { cms, team } = await english();

      const write = data
        ? cms.update("sections", team.id, data, { ...de, draft: by === "draft" })
        : cms.copyLocale("sections", team.id, { from: "en", to: "de" });

      await expect(write).rejects.toMatchObject({ errors: { parent: text } });
      expect((await cms.withDrafts().findById("sections", team.id))!.locales).toEqual(["en"]);
    },
  );

  it("needs a version in the language with a parent field that all languages share, too", async () => {
    const { cms, team } = await english({
      fields: {
        title: { type: "text", required: true },
        parent: {
          type: "relation",
          collection: "sections",
          onDelete: "restrict",
          localized: false,
        },
      },
    });

    await expect(cms.update("sections", team.id, { title: "T" }, de)).rejects.toThrow(
      ValidationError,
    );
  });

  it("allows a drafted translation under a drafted one, and a publish only after the parent's", async () => {
    const { cms, about, team } = await english();
    const draft = { ...de, draft: true };
    await cms.update("sections", about.id, { title: "Über uns" }, draft);
    await cms.update("sections", team.id, { title: "Mannschaft" }, draft);

    await expect(cms.publish("sections", team.id, de)).rejects.toMatchObject({
      errors: { parent: "Publish the parent first" },
    });
    expect((await cms.findById("sections", team.id))!.locales).toEqual(["en"]);

    await cms.publish("sections", about.id, de);
    expect((await cms.publish("sections", team.id, de))!.parent).toBe(about.id);
  });

  it("needs no version in the language where the site falls back to the default one", async () => {
    const { cms, about, team } = await english({}, true);

    const saved = await cms.update("sections", team.id, { title: "Mannschaft" }, de);

    expect(saved!.parent).toBe(about.id);
  });

  it("MUST be published before a document goes live without languages", async () => {
    const cms = make() as unknown as LocalApi;
    const about = await cms.create("events", { title: "About" }, { draft: true });
    const team = await cms.create("events", { title: "Team", parent: about.id }, { draft: true });
    const refused = { errors: { parent: "Publish the parent first" } };

    await expect(cms.publish("events", team.id)).rejects.toMatchObject(refused);
    await expect(cms.create("events", { title: "X", parent: about.id })).rejects.toMatchObject(
      refused,
    );

    await cms.publish("events", about.id);
    expect((await cms.publish("events", team.id))!.publishedAt).not.toBeNull();
  });

  it("MUST be published before a live document is drafted there", async () => {
    const cms = make() as unknown as LocalApi;
    const about = await cms.create("events", { title: "About" }, { draft: true });
    const team = await cms.create("events", { title: "Team" });
    const move = () => cms.update("events", team.id, { parent: about.id }, { draft: true });

    await expect(move()).rejects.toMatchObject({ errors: { parent: "Publish the parent first" } });

    await cms.publish("events", about.id);
    expect((await move())!.parent).toBe(about.id);
  });

  it("does not block changes of a live document that sat under a draft before the option", async () => {
    const { database } = testDb();
    const plain = { title: { type: "text", required: true }, parent } as const;
    const before = defineCms({ ...base, database, collections: { events: { fields: plain } } });
    const about = await before.create("events", { title: "About" }, { draft: true });
    const team = await before.create("events", { title: "Team", parent: about.id });
    const cms = defineCms({
      ...base,
      database,
      collections: { events: { nested: { parent: "parent" }, fields: plain } },
    });

    expect((await cms.update("events", team.id, { title: "Crew" }))!.title).toBe("Crew");
  });

  it("is checked again when a hook sets another one", async () => {
    const drafted: { id?: string } = {};
    const { cms } = sections({
      hooks: {
        beforeChange: [
          ({ data }: { data: Record<string, unknown> }) =>
            data.title === "Moved" ? { ...data, parent: drafted.id } : data,
        ],
      },
    });
    drafted.id = (await cms.create("sections", { title: "Draft" }, { draft: true })).id;
    const team = await cms.create("sections", { title: "Team" });

    await expect(cms.update("sections", team.id, { title: "Moved" })).rejects.toMatchObject({
      errors: { parent: "Publish the parent first" },
    });
    expect(await cms.findById("sections", team.id)).toMatchObject({ title: "Team", parent: null });
  });

  it("reports an unknown id as unknown", async () => {
    const cms = make() as unknown as LocalApi;

    await expect(cms.create("events", { title: "X", parent: "nope" })).rejects.toThrow(
      'Unknown id in "events"',
    );
  });

  it("goes live before its nested documents, and is deleted after them, in a bulk request", async () => {
    const cms = make();
    const a = await cms.create("events", { title: "A" }, { draft: true });
    const b = await cms.create("events", { title: "B", parent: a.id }, { draft: true });
    const c = await cms.create("events", { title: "C", parent: b.id }, { draft: true });
    const { client } = setup(cms);
    await client.signUp(admin);
    const ids = [c.id, a.id, b.id];

    expect(await client.bulk("events", "publish", ids)).toEqual({ done: ids, failed: [] });
    expect(await client.bulk("events", "delete", [a.id, c.id, b.id])).toEqual({
      done: [a.id, c.id, b.id],
      failed: [],
    });
  });

  it("does not keep a bulk request from the other documents when one is gone", async () => {
    const cms = make();
    const a = await cms.create("events", { title: "A" }, { draft: true });
    const b = await cms.create("events", { title: "B", parent: a.id }, { draft: true });
    const { client } = setup(cms);
    await client.signUp(admin);

    const result = await client.bulk("events", "publish", [b.id, "gone", a.id]);

    expect(result.done).toEqual([b.id, a.id]);
    expect(result.failed).toMatchObject([{ id: "gone", status: 404 }]);
  });

  it("answers 400 over HTTP for a publish before the parent's", async () => {
    const cms = make() as unknown as LocalApi;
    const about = await cms.create("events", { title: "About" }, { draft: true });
    const team = await cms.create("events", { title: "Team", parent: about.id }, { draft: true });
    const { client } = setup(cms as never);
    await client.signUp(admin);

    const answer = await client.publish("events" as never, team.id).catch((e: CmsError) => e);

    expect(answer).toMatchObject({
      status: 400,
      body: { errors: { parent: "Publish the parent first" } },
    });
  });
});

describe("a parent with nested documents", () => {
  const de = { locale: "de" };
  const draftDe = { locale: "de", draft: true };

  // "Team" sits inside "About" in English and German, both live.
  async function translated(extra: object = {}, fallback = false) {
    const { cms, ...rest } = sections(extra, fallback);
    const about = await cms.create("sections", { title: "About" });
    const team = await cms.create("sections", { title: "Team", parent: about.id });
    await cms.update("sections", about.id, { title: "Über uns" }, de);
    await cms.update("sections", team.id, { title: "Mannschaft" }, de);
    return { cms, about, team, ...rest };
  }

  const blockedBy = (id: string) => ({
    code: "NESTED",
    references: [{ collection: expect.any(String), id }],
  });

  it("stays published while a nested document is, without languages", async () => {
    const cms = make() as unknown as LocalApi;
    const about = await cms.create("events", { title: "About" });
    const team = await cms.create("events", { title: "Team", parent: about.id });
    await cms.create("events", { title: "Draft", parent: about.id }, { draft: true });

    await expect(cms.unpublish("events", about.id)).rejects.toMatchObject(blockedBy(team.id));
    expect((await cms.findById("events", about.id))!.publishedAt).not.toBeNull();

    await cms.unpublish("events", team.id);
    expect((await cms.unpublish("events", about.id))!.publishedAt).toBeNull();
  });

  it("stays published while a nested document has left or entered it only as a draft", async () => {
    const cms = make() as unknown as LocalApi;
    const from = await cms.create("events", { title: "From" });
    const to = await cms.create("events", { title: "To" });
    const team = await cms.create("events", { title: "Team", parent: from.id });
    await cms.update("events", team.id, { parent: to.id }, { draft: true });

    await expect(cms.unpublish("events", from.id)).rejects.toMatchObject(blockedBy(team.id));
    await expect(cms.unpublish("events", to.id)).rejects.toMatchObject(blockedBy(team.id));

    await cms.publish("events", team.id);
    expect((await cms.unpublish("events", from.id))!.publishedAt).toBeNull();
  });

  it("is unpublished in one language on its own", async () => {
    const { cms, about, team } = await translated();

    await expect(cms.unpublish("sections", about.id, de)).rejects.toMatchObject(blockedBy(team.id));

    await cms.unpublish("sections", team.id, de);
    await cms.unpublish("sections", about.id, de);
    expect((await cms.findById("sections", about.id))!.locales).toEqual(["en"]);
  });

  it("keeps a translation while a nested document has one, drafts included", async () => {
    const { cms, about, team } = await translated();
    await cms.unpublish("sections", team.id, de);

    await expect(cms.removeLocale("sections", about.id, "de")).rejects.toMatchObject(
      blockedBy(team.id),
    );

    await cms.removeLocale("sections", team.id, "de");
    await cms.removeLocale("sections", about.id, "de");
    expect((await cms.findById("sections", about.id))!.locales).toEqual(["en"]);
  });

  it.each([
    ["the draft", {}],
    ["every draft", { all: true }],
  ])("keeps a translation that is only a draft when %s is discarded", async (_, options) => {
    const { cms } = sections({}, false);
    const about = await cms.create("sections", { title: "About" });
    const team = await cms.create("sections", { title: "Team", parent: about.id });
    await cms.update("sections", about.id, { title: "Über uns" }, draftDe);
    await cms.update("sections", team.id, { title: "Mannschaft" }, draftDe);

    await expect(
      cms.discard("sections", about.id, { ...de, ...options } as never),
    ).rejects.toMatchObject(blockedBy(team.id));
    expect((await cms.withDrafts().findById("sections", about.id))!.locales).toEqual(["en", "de"]);
  });

  it("discards the draft of a translation that is live", async () => {
    const { cms, about } = await translated();
    await cms.update("sections", about.id, { title: "Neu" }, draftDe);

    expect((await cms.discard("sections", about.id, de))!.title).toBe("Über uns");
  });

  it("gives way to the default language where the site falls back, which then has to stay", async () => {
    const { cms, about, team } = await translated({}, true);

    await cms.unpublish("sections", about.id, de);
    await cms.unpublish("sections", team.id, { locale: "en" });

    // "Team" is live in German only, under the English "About".
    await expect(cms.unpublish("sections", about.id, { locale: "en" })).rejects.toMatchObject(
      blockedBy(team.id),
    );
  });

  it("answers 409 over HTTP, and is unpublished after them in a bulk request", async () => {
    const cms = make();
    const about = await cms.create("events", { title: "About" });
    const team = await cms.create("events", { title: "Team", parent: about.id });
    const { client } = setup(cms);
    await client.signUp(admin);

    await expect(client.unpublish("events", about.id)).rejects.toMatchObject({
      status: 409,
      body: { code: "NESTED", references: [{ collection: "events", id: team.id }] },
    });
    const ids = [about.id, team.id];
    expect(await client.bulk("events", "unpublish", ids)).toEqual({ done: ids, failed: [] });
  });

  it.each([
    ["saved", {}],
    ["drafted", { draft: true }],
  ])("cannot end up inside itself by a move that is %s", async (_, options) => {
    const cms = make() as unknown as LocalApi;
    const a = await cms.create("events", { title: "A" });
    const b = await cms.create("events", { title: "B", parent: a.id });
    const c = await cms.create("events", { title: "C", parent: b.id });
    const refused = { errors: { parent: "Cannot be inside itself" } };

    for (const id of [a.id, c.id])
      await expect(cms.update("events", a.id, { parent: id }, options)).rejects.toMatchObject(
        refused,
      );
  });

  it("cannot end up inside itself by a save against the draft of another", async () => {
    const cms = make() as unknown as LocalApi;
    const a = await cms.create("events", { title: "A" });
    const b = await cms.create("events", { title: "B" });
    await cms.update("events", b.id, { parent: a.id }, { draft: true });

    await expect(cms.update("events", a.id, { parent: b.id })).rejects.toThrow(
      "Cannot be inside itself",
    );
  });

  it("fits every language of a document when all languages share the parent field", async () => {
    const shared = {
      fields: { ...sectionFields, parent: { ...sectionFields.parent, localized: false } },
    };
    const { cms, team } = await translated(shared);
    const other = await cms.create("sections", { title: "Other" });
    const move = () => cms.update("sections", team.id, { parent: other.id });

    await expect(move()).rejects.toMatchObject({
      errors: { parent: 'Publish the parent in "de" first' },
    });

    await cms.update("sections", other.id, { title: "Andere" }, de);
    expect((await move())!.parent).toBe(other.id);
  });
});

describe("maxDepth", () => {
  const de = { locale: "de" };
  const draft = { draft: true };
  const refused = { errors: { parent: "Only 3 levels are allowed" } };
  const limited = (extra: object = {}, fallback = true) =>
    sections({ nested: { parent: "parent", maxDepth: 3 }, ...extra }, fallback).cms;

  // One document per title, each inside the one before it.
  async function chain(cms: LocalApi, titles: string[], options: object = {}) {
    const ids: string[] = [];
    for (const title of titles)
      ids.push((await cms.create("sections", { title, parent: ids.at(-1) ?? null }, options)).id);
    return ids;
  }

  it("is sent in /schema", async () => {
    const { client } = setup(limited() as never);
    await client.signUp(admin);

    const { collections } = await client.getSchema();
    expect(collections).toMatchObject({ sections: { nested: { maxDepth: 3 } } });
  });

  it.each([
    ["saved", {}],
    ["drafted", draft],
  ])("refuses a new document below the last level that is %s", async (_, options) => {
    const cms = limited();
    const ids = await chain(cms, ["A", "B", "C"], options);

    await expect(
      cms.create("sections", { title: "D", parent: ids[2] }, options),
    ).rejects.toMatchObject(refused);
    expect(await cms.withDrafts().count("sections")).toBe(3);
  });

  it.each([
    ["saved", {}],
    ["drafted", draft],
  ])("counts the nested documents of a move that is %s", async (_, options) => {
    const cms = limited();
    const [a, b] = await chain(cms, ["A", "B"]);
    const [x, y] = await chain(cms, ["X", "Y"]);

    await expect(cms.update("sections", x!, { parent: b }, options)).rejects.toMatchObject(refused);
    expect((await cms.update("sections", x!, { parent: a }, options))!.parent).toBe(a);
    expect((await cms.update("sections", y!, { parent: null }, options))!.parent).toBeNull();
  });

  it("refuses a publish that makes the site too deep while a move out is still a draft", async () => {
    const cms = limited();
    const [, , c] = await chain(cms, ["A", "B", "C"]);
    const d = await cms.create("sections", { title: "D" });
    await cms.update("sections", c!, { parent: null }, draft);
    await cms.update("sections", d.id, { parent: c }, draft);

    await expect(cms.publish("sections", d.id)).rejects.toMatchObject(refused);

    await cms.publish("sections", c!);
    expect((await cms.publish("sections", d.id))!.parent).toBe(c);
  });

  it("counts the levels of the language of the write", async () => {
    const cms = limited({}, false);
    const [a, , c] = await chain(cms, ["A", "B", "C"]);
    await cms.update("sections", a!, { title: "A" }, de);
    await cms.update("sections", c!, { title: "C", parent: a }, de);
    const d = await cms.create("sections", { title: "D" });

    await expect(cms.update("sections", d.id, { parent: c })).rejects.toMatchObject(refused);
    const saved = await cms.update("sections", d.id, { title: "D", parent: c }, de);
    expect(saved!.parent).toBe(c);
  });

  it("keeps documents that are too deep already editable, and lets them move up", async () => {
    const { database } = testDb();
    const open = (maxDepth?: number) =>
      defineCms({
        ...base,
        collections: {
          sections: { nested: { parent: "parent", maxDepth }, fields: sectionFields },
        },
        database,
      } as never) as unknown as LocalApi;
    const ids = await chain(open(), ["A", "B", "C", "D"]);
    const cms = open(3);

    expect((await cms.update("sections", ids[3]!, { title: "D!" }))!.title).toBe("D!");
    expect((await cms.update("sections", ids[3]!, { parent: ids[1] }))!.parent).toBe(ids[1]);
    await expect(cms.update("sections", ids[3]!, { parent: ids[2] })).rejects.toMatchObject(
      refused,
    );
  });
});
