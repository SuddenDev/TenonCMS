import { beforeEach, describe, expect, it } from "vitest";
import { defineCms } from "../index.ts";
import { testDatabase } from "./setup.ts";

describe("root hooks", () => {
  const calls: string[] = [];
  const log =
    (where: string, stage: string) =>
    ({ collection, global }: { collection?: string; global?: string }) =>
      void calls.push(`${where}:${stage}:${collection ?? global}`);
  const stages = [
    "beforeOperation",
    "beforeValidate",
    "beforeChange",
    "afterChange",
    "beforeRead",
    "afterRead",
    "beforeDelete",
    "afterDelete",
    "afterOperation",
  ] as const;
  const hooksOf = (where: string) =>
    Object.fromEntries(stages.map((stage) => [stage, [log(where, stage)]]));
  const make = () =>
    defineCms({
      hooks: {
        ...hooksOf("root"),
        // A root hook MAY replace the main value, like a collection hook.
        afterRead: [log("root", "afterRead"), ({ docs }) => docs.map((d) => ({ ...d, seen: 1 }))],
      },
      collections: { posts: { fields: { title: { type: "text" } }, hooks: hooksOf("posts") } },
      globals: { site: { fields: { name: { type: "text" } } } },
      database: testDatabase(),
      secret: "x".repeat(32),
    });
  beforeEach(() => void calls.splice(0));

  it("run after the collection's hooks in every stage", async () => {
    const cms = make();
    const post = await cms.create("posts", { title: "a" });
    expect(post).toMatchObject({ seen: 1 });
    expect(calls).toEqual([
      "posts:beforeOperation:posts",
      "root:beforeOperation:posts",
      "posts:beforeValidate:posts",
      "root:beforeValidate:posts",
      "posts:beforeChange:posts",
      "root:beforeChange:posts",
      "posts:afterChange:posts",
      "root:afterChange:posts",
      "posts:afterRead:posts",
      "root:afterRead:posts",
      "posts:afterOperation:posts",
      "root:afterOperation:posts",
    ]);
    calls.splice(0);
    await cms.find("posts");
    expect(calls).toEqual([
      "posts:beforeOperation:posts",
      "root:beforeOperation:posts",
      "posts:beforeRead:posts",
      "root:beforeRead:posts",
      "posts:afterRead:posts",
      "root:afterRead:posts",
      "posts:afterOperation:posts",
      "root:afterOperation:posts",
    ]);
    calls.splice(0);
    await cms.delete("posts", post.id);
    expect(calls).toEqual([
      "posts:beforeOperation:posts",
      "root:beforeOperation:posts",
      "posts:beforeDelete:posts",
      "root:beforeDelete:posts",
      "posts:afterDelete:posts",
      "root:afterDelete:posts",
      "posts:afterOperation:posts",
      "root:afterOperation:posts",
    ]);
  });

  it("run the global stages for globals", async () => {
    const cms = make();
    await cms.setGlobal("site", { name: "x" });
    expect(await cms.getGlobal("site")).toMatchObject({ seen: 1 });
    expect(calls).toEqual([
      "root:beforeValidate:site",
      "root:beforeChange:site",
      "root:afterChange:site",
      "root:afterRead:site",
      "root:beforeRead:site",
      "root:afterRead:site",
    ]);
  });
});

describe("populated hooks", () => {
  it("run read hooks on populated documents once per collection per hop", async () => {
    const calls: string[] = [];
    let seen: unknown;
    const count = ({ docs, collection }: { docs: unknown[]; collection?: string }) =>
      void calls.push(`${collection}:${docs.length}`);
    const cms = defineCms({
      collections: {
        authors: {
          fields: {
            name: { type: "text", hooks: { afterRead: [({ value }) => value?.toUpperCase()] } },
            posts: { type: "join", collection: "posts", on: "author" },
          },
          hooks: { beforeRead: [({ context }) => void (context.seen = true)], afterRead: [count] },
        },
        tags: { fields: { name: { type: "text" } }, hooks: { afterRead: [count] } },
        posts: {
          fields: {
            title: { type: "text" },
            author: { type: "relation", collection: "authors" },
            tags: { type: "relation", collection: "tags", many: true },
          },
          hooks: { afterRead: [({ context }) => void (seen = context.seen), count] },
        },
      },
      database: testDatabase(),
      secret: "x".repeat(32),
    });
    const [a1, a2] = [
      await cms.create("authors", { name: "ann" }),
      await cms.create("authors", { name: "bo" }),
    ];
    const [t1, t2] = [
      await cms.create("tags", { name: "x" }),
      await cms.create("tags", { name: "y" }),
    ];
    await cms.create("posts", { title: "1", author: a1.id, tags: [t1.id] });
    await cms.create("posts", { title: "2", author: a2.id, tags: [t1.id, t2.id] });
    await cms.create("posts", { title: "3", author: a1.id });
    calls.length = 0;
    const posts = await cms.find("posts");
    expect(calls.sort()).toEqual(["authors:2", "posts:3", "tags:2"]);
    expect(seen).toBe(true);
    expect(posts.map((p) => p.author?.name)).toEqual(["ANN", "BO", "ANN"]);
    calls.length = 0;
    expect(
      (await cms.findById("authors", a1.id, { populate: { posts: true } }))?.posts,
    ).toHaveLength(2);
    expect(calls.sort()).toEqual(["authors:1", "posts:2"]);
  });

  it("overlap between the fields and block types of a read, but not inside a transaction", async () => {
    let active = 0;
    let peak = 0;
    const track = async () => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
    };
    const author = { type: "relation", collection: "authors" } as const;
    const insideTransaction: unknown[] = [];
    const cms = defineCms({
      collections: {
        authors: { fields: { name: { type: "text" } }, hooks: { afterRead: [track] } },
        posts: {
          fields: {
            author,
            editor: author,
            content: {
              type: "blocks",
              blocks: { quote: { fields: { author } }, card: { fields: { author } } },
            },
          },
        },
        logs: {
          fields: { text: { type: "text" } },
          hooks: {
            afterChange: [
              async ({ cms }) => {
                peak = 0;
                insideTransaction.push(...(await cms.find("posts")));
              },
            ],
          },
        },
      },
      database: testDatabase(),
      secret: "x".repeat(32),
    });
    const [ann, bo] = [
      await cms.create("authors", { name: "Ann" }),
      await cms.create("authors", { name: "Bo" }),
    ];
    await cms.create("posts", {
      author: ann.id,
      editor: bo.id,
      content: [
        { blockType: "quote", author: ann.id },
        { blockType: "card", author: bo.id },
      ],
    });
    const expected = {
      author: { name: "Ann" },
      editor: { name: "Bo" },
      content: [{ author: { name: "Ann" } }, { author: { name: "Bo" } }],
    };

    peak = 0;
    expect(await cms.find("posts")).toMatchObject([expected]);
    expect(peak).toBe(4);

    await cms.create("logs", { text: "x" });
    expect(insideTransaction).toMatchObject([expected]);
    expect(peak).toBe(1);
  });

  it("fail the read when one field fails", async () => {
    const cms = defineCms({
      collections: {
        authors: { fields: { name: { type: "text" } } },
        tags: {
          fields: { name: { type: "text" } },
          hooks: {
            beforeRead: [
              ({ context }) => {
                if (context.populating) throw new Error("no tags");
              },
            ],
          },
        },
        posts: {
          fields: {
            author: { type: "relation", collection: "authors" },
            tag: { type: "relation", collection: "tags" },
          },
          hooks: { beforeRead: [({ context }) => void (context.populating = true)] },
        },
      },
      database: testDatabase(),
      secret: "x".repeat(32),
    });
    const author = await cms.create("authors", { name: "Ann" });
    const tag = await cms.create("tags", { name: "x" });
    await cms.create("posts", { author: author.id, tag: tag.id });
    await expect(cms.find("posts")).rejects.toThrow("no tags");
  });
});
