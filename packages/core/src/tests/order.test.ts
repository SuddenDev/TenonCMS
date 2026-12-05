import { describe, expect, it } from "vitest";
import { CmsError } from "../client/index.ts";
import { defineCms, type AccessArgs } from "../index.ts";
import { ValidationError } from "../errors.ts";
import { admin, fastAuth, localized, setup, testDatabase, withAdmin } from "./setup.ts";

const make = () =>
  defineCms({
    roles: { author: {} },
    collections: {
      faq: {
        orderable: true,
        fields: { question: { type: "text", required: true }, live: { type: "boolean" } },
      },
      failing: {
        orderable: true,
        fields: { question: { type: "text" } },
        hooks: {
          afterOperation: [
            ({ operation }) => {
              if (operation === "update") throw new Error("rolled back");
            },
          ],
        },
      },
      notes: {
        orderable: true,
        fields: { question: { type: "text" } },
        access: {
          create: ["admin", "author"],
          update: ({ user }: AccessArgs) =>
            user?.role === "author" ? { createdBy: user.id } : true,
        },
      },
      posts: { fields: { title: { type: "text" } } },
      ranked: { fields: { title: { type: "text" }, custom: { type: "number" } } },
    },
    media: false,
    settings: false,
    database: testDatabase(),
    secret: "x".repeat(32),
    auth: fastAuth,
  });

type Cms = ReturnType<typeof make>;

async function seed(cms: Cms, collection: "faq" | "failing", ...questions: string[]) {
  const ids: Record<string, string> = {};
  for (const question of questions) {
    const data = collection === "faq" ? { question, live: question !== "B" } : { question };
    ids[question] = (await cms.create(collection, data)).id;
  }
  return ids;
}

const questions = (docs: { question?: string | null }[]) => docs.map((d) => d.question);

describe("custom order", () => {
  it("lists new documents first, and `-custom` in reverse", async () => {
    const cms = make();
    await seed(cms, "faq", "A", "B", "C");

    expect(questions(await cms.find("faq"))).toEqual(["C", "B", "A"]);
    expect(questions(await cms.find("faq", { sort: "-custom" }))).toEqual(["A", "B", "C"]);
  });

  it("places a document directly before or after another", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A", "B", "C");

    expect(await cms.reorder("faq", ids.A, { before: ids.C })).toBe(true);
    expect(questions(await cms.find("faq"))).toEqual(["A", "C", "B"]);

    await cms.reorder("faq", ids.A, { after: ids.C });
    expect(questions(await cms.find("faq"))).toEqual(["C", "A", "B"]);

    await cms.reorder("faq", ids.C, { after: ids.B });
    expect(questions(await cms.find("faq"))).toEqual(["A", "B", "C"]);
  });

  it("puts new documents first after a reorder", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A", "B");
    await cms.reorder("faq", ids.A, { before: ids.B });
    await seed(cms, "faq", "C", "D");

    expect(questions(await cms.find("faq"))).toEqual(["D", "C", "A", "B"]);
  });

  it("places a document next to one a filter shows, before the hidden one after it", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A", "B", "C");
    await cms.reorder("faq", ids.A, { after: ids.C });

    expect(questions(await cms.find("faq", { where: { live: true } }))).toEqual(["C", "A"]);
    expect(questions(await cms.find("faq"))).toEqual(["C", "A", "B"]);
  });

  it("keeps the order when many moves use up the space between two documents", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A", "B", "C");
    for (let i = 0; i < 40; i++) {
      await cms.reorder("faq", ids.A, { after: ids.C });
      await cms.reorder("faq", ids.B, { after: ids.C });
    }

    expect(questions(await cms.find("faq"))).toEqual(["C", "B", "A"]);
  });

  it("replaces the custom order with the order of a sort, then places the document", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A", "B", "C", "D");
    await cms.reorder("faq", ids.A, { before: ids.D });

    expect(await cms.reorder("faq", ids.D, { after: ids.A }, { sort: "question" })).toBe(true);
    expect(questions(await cms.find("faq"))).toEqual(["A", "D", "B", "C"]);
  });

  it("puts the documents a sort does not list after the others", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A", "B");
    await cms.create("faq", { question: "D" }, { draft: true });
    Object.assign(ids, await seed(cms, "faq", "C"));

    await cms.reorder("faq", ids.C, { after: ids.A }, { sort: "question" });

    expect(questions(await cms.find("faq"))).toEqual(["A", "C", "B"]);
    expect(questions(await cms.withDrafts().find("faq"))).toEqual(["A", "C", "B", "D"]);
  });

  it("finds the documents no move has placed with `custom: null`", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A", "B");
    expect(await cms.count("faq", { where: { custom: { ne: null } } })).toBe(0);

    await cms.reorder("faq", ids.A, { before: ids.B });
    await seed(cms, "faq", "C");

    expect(await cms.count("faq", { where: { custom: { ne: null } } })).toBe(2);
    expect(questions(await cms.find("faq", { where: { custom: null } }))).toEqual(["C"]);
    await expect(cms.count("faq", { where: { custom: 1 } as never })).rejects.toThrow(
      ValidationError,
    );
  });

  it("rejects a placement next to itself, an unknown neighbour, an invalid placement and an invalid sort", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A", "B");
    const reorder = (placement: unknown, options?: unknown) =>
      cms.reorder("faq", ids.A, placement as never, options as never);

    await expect(reorder({ after: ids.A })).rejects.toThrow(ValidationError);
    await expect(reorder({ before: "missing" })).rejects.toThrow(ValidationError);
    await expect(reorder({})).rejects.toThrow(ValidationError);
    await expect(reorder({ before: ids.B, after: ids.B })).rejects.toThrow(ValidationError);
    await expect(reorder({ after: 1 })).rejects.toThrow(ValidationError);
    await expect(reorder({ after: ids.B }, { sort: "nope" })).rejects.toThrow(ValidationError);
    expect(questions(await cms.find("faq"))).toEqual(["B", "A"]);
    () =>
      // @ts-expect-error `nope` is no field of `faq`.
      cms.reorder("faq", ids.A, { after: ids.B }, { sort: "nope" });
  });

  it("returns false for a missing document", async () => {
    const cms = make();
    const ids = await seed(cms, "faq", "A");

    expect(await cms.reorder("faq", "missing", { after: ids.A })).toBe(false);
  });

  it("rejects a reorder, a sort and a filter by order in a collection that is not orderable", async () => {
    const cms = make();
    const post = await cms.create("posts", { title: "A" });
    const other = await cms.create("posts", { title: "B" });

    // @ts-expect-error `custom` sorts only an orderable collection.
    await expect(cms.find("posts", { sort: "custom" })).rejects.toThrow(ValidationError);
    // @ts-expect-error `custom` filters only an orderable collection.
    await expect(cms.count("posts", { where: { custom: null } })).rejects.toThrow(ValidationError);
    await expect(
      // @ts-expect-error `posts` is not orderable.
      cms.reorder("posts", post.id, { after: other.id }),
    ).rejects.toThrow(/not orderable/);
  });

  it("sorts and filters a field named custom in a collection that is not orderable", async () => {
    const cms = make();
    await cms.create("ranked", { title: "B", custom: 1 });
    await cms.create("ranked", { title: "A", custom: 2 });
    const titles = (docs: { title?: string | null }[]) => docs.map((d) => d.title);

    expect(titles(await cms.find("ranked", { sort: "custom" }))).toEqual(["B", "A"]);
    expect(titles(await cms.find("ranked", { where: { custom: 2 } }))).toEqual(["A"]);
  });

  it("writes nothing when the operation fails", async () => {
    const cms = make();
    const ids = await seed(cms, "failing", "A", "B");

    await expect(cms.reorder("failing", ids.A, { before: ids.B })).rejects.toThrow("rolled back");
    await expect(
      cms.reorder("failing", ids.B, { after: ids.A }, { sort: "question" }),
    ).rejects.toThrow("rolled back");
    expect(questions(await cms.find("failing"))).toEqual(["B", "A"]);
  });

  it("rejects a field named custom in an orderable collection", () => {
    expect(() =>
      defineCms({
        collections: { faq: { orderable: true, fields: { custom: { type: "number" } } } },
        media: false,
        database: testDatabase(),
        secret: "x".repeat(32),
      }),
    ).toThrow(/reserved/);
  });
});

describe("custom order over HTTP", () => {
  it("reorders for a signed-in editor and sorts by the custom order", async () => {
    const env = setup(make());
    const ids = await seed(env.cms, "faq", "A", "B", "C");
    await env.client.signUp(admin);

    await env.client.reorder("faq", ids.A, { after: ids.C });

    expect(questions(await env.client.find("faq"))).toEqual(["C", "A", "B"]);
    expect(questions(await env.client.find("faq", { sort: "-custom" }))).toEqual(["B", "A", "C"]);
  });

  it("replaces the order with a sort and counts the placed documents", async () => {
    const env = setup(make());
    const ids = await seed(env.cms, "faq", "A", "B", "C");
    await env.client.signUp(admin);

    await env.client.reorder("faq", ids.C, { after: ids.A }, { sort: "question" });

    expect(questions(await env.client.find("faq"))).toEqual(["A", "C", "B"]);
    expect(await env.client.count("faq", { where: { custom: { ne: null } } })).toBe(3);
  });

  it("replaces the order with a sort in the locale of the request", async () => {
    const env = localized({ collections: { posts: { orderable: true } } });
    await env.client.signUp(admin);
    const ids: string[] = [];
    for (const [en, de] of [
      ["A", "C"],
      ["B", "B"],
      ["C", "A"],
    ]) {
      const { id } = await env.cms.create("posts", { title: en });
      await env.cms.update("posts", id, { title: de }, { locale: "de" });
      ids.push(id);
    }

    // `localized()` types its collections loosely, so `posts` is not known as orderable.
    await env.client.reorder(
      "posts" as never,
      ids[0],
      { before: ids[1] },
      { sort: "title", locale: "de" },
    );

    const titles = (await env.cms.find("posts")).map((d) => d.title);
    expect(titles).toEqual(["C", "A", "B"]);
  });

  it("denies an anonymous caller and answers 404 for a missing document", async () => {
    const env = setup(make());
    const ids = await seed(env.cms, "faq", "A", "B");

    await expect(env.client.reorder("faq", ids.A, { after: ids.B })).rejects.toMatchObject({
      status: 401,
    });
    await env.client.signUp(admin);
    await expect(env.client.reorder("faq", "missing", { after: ids.B })).rejects.toThrow(CmsError);
    await expect(env.client.reorder("faq", "missing", { after: ids.B })).rejects.toMatchObject({
      status: 404,
    });
    expect(questions(await env.client.find("faq"))).toEqual(["B", "A"]);
  });

  it("answers 400 for an invalid placement", async () => {
    const env = setup(make());
    const ids = await seed(env.cms, "faq", "A", "B");
    await env.client.signUp(admin);

    await expect(env.client.reorder("faq", ids.A, { before: 1 } as never)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("lets a rule with a `where` move its own document, but not replace the whole order", async () => {
    const env = await withAdmin(make());
    await env.create({ name: "Au", email: "au@b.co", password: "password123", role: "author" });
    const author = setup(env.cms);
    await author.client.signIn({ email: "au@b.co", password: "password123" });
    const other = await env.client.create("notes", { question: "A" });
    const own = await author.client.create("notes", { question: "B" });

    await author.client.reorder("notes", own.id, { after: other.id });
    await expect(
      author.client.reorder("notes", own.id, { before: other.id }, { sort: "question" }),
    ).rejects.toMatchObject({ status: 403 });

    expect(questions(await env.client.find("notes"))).toEqual(["A", "B"]);
  });
});
