import { describe, expect, it } from "vitest";
import { defineCms } from "../index.ts";
import { fastAuth, localized, origin, testDatabase, testDb, withMedia } from "./setup.ts";

const make = (database = testDatabase(), extra: Record<string, object> = {}) =>
  defineCms({
    collections: {
      ...extra,
      posts: { fields: { title: { type: "text", required: true } } },
      faq: { orderable: true, fields: { question: { type: "text" } } },
      failing: {
        fields: { title: { type: "text" } },
        hooks: {
          afterChange: [
            () => {
              throw new Error("rolled back");
            },
          ],
        },
      },
    },
    globals: { site: { fields: { name: { type: "text" } } } },
    media: false,
    settings: false,
    database,
    secret: "x".repeat(32),
    auth: fastAuth,
  });

type Fetcher = { fetch(request: Request): Promise<Response> };

const read = (cms: Fetcher) => cms.fetch(new Request(`${origin}/_tenon/content-version`));
const version = async (cms: Fetcher) => (await read(cms)).json() as Promise<{ version: string }>;

/** Runs `change` and tells whether the content version differs afterwards. */
async function bumps(cms: Fetcher, change: () => Promise<unknown>) {
  const before = await version(cms);
  await change();
  return (await version(cms)).version !== before.version;
}

describe("content version", () => {
  it("answers a string that caches MUST NOT keep, and keeps it between reads", async () => {
    const cms = make();

    const res = await read(cms);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ version: expect.any(String) });
    expect(await bumps(cms, () => cms.find("posts"))).toBe(false);
  });

  it("changes when a document is created, updated, unpublished, published or deleted", async () => {
    const cms = make();
    let id = "";

    expect(await bumps(cms, async () => ({ id } = await cms.create("posts", { title: "A" })))).toBe(
      true,
    );
    expect(await bumps(cms, () => cms.update("posts", id, { title: "B" }))).toBe(true);
    expect(await bumps(cms, () => cms.unpublish("posts", id))).toBe(true);
    expect(await bumps(cms, () => cms.publish("posts", id))).toBe(true);
    expect(await bumps(cms, () => cms.delete("posts", id))).toBe(true);
  });

  it("keeps the version for a draft save and a discarded draft", async () => {
    const cms = make();
    const { id } = await cms.create("posts", { title: "A" });

    expect(await bumps(cms, () => cms.create("posts", { title: "Draft" }, { draft: true }))).toBe(
      false,
    );
    expect(await bumps(cms, () => cms.update("posts", id, { title: "B" }, { draft: true }))).toBe(
      false,
    );
    expect(await bumps(cms, () => cms.discard("posts", id))).toBe(false);
  });

  it("changes when a global is set and when a document moves in the custom order", async () => {
    const cms = make();
    const a = await cms.create("faq", { question: "A" });
    const b = await cms.create("faq", { question: "B" });

    expect(await bumps(cms, () => cms.setGlobal("site", { name: "Tenon" }))).toBe(true);
    expect(await bumps(cms, () => cms.reorder("faq", a.id, { before: b.id }))).toBe(true);
  });

  it("keeps the version when the write rolls back", async () => {
    const cms = make();

    expect(
      await bumps(cms, () => cms.create("failing", { title: "A" }).catch(() => undefined)),
    ).toBe(false);
  });

  it("changes when a locale of a document is removed", async () => {
    const { cms } = localized();
    const { id } = await cms.create("posts", { title: "Hello", slug: "hello" });
    await cms.update("posts", id, { title: "Hallo", slug: "hallo" }, { locale: "de" });

    expect(await bumps(cms, () => cms.removeLocale("posts", id, "de"))).toBe(true);
  });

  it("changes when a media file is uploaded, changed or deleted", async () => {
    const { cms } = withMedia();
    const file = () => new TextEncoder().encode("hello");
    let id = "";

    expect(
      await bumps(
        cms,
        async () =>
          ({ id } = await cms.media.upload(file(), { filename: "a.txt", mimeType: "text/plain" })),
      ),
    ).toBe(true);
    expect(await bumps(cms, () => cms.media.update(id, { alt: "A file" }))).toBe(true);
    expect(await bumps(cms, () => cms.media.delete(id))).toBe(true);
  });

  it("changes when an archive is imported, and keeps the version for an export", async () => {
    const source = make();
    await source.create("posts", { title: "A" });
    const archive = await new Response(await source.export()).blob();
    const cms = make();

    expect(await bumps(cms, () => cms.import(archive))).toBe(true);
    expect(await bumps(cms, () => cms.export())).toBe(false);
  });

  it("changes when a prune deletes content, and keeps the version when it finds none", async () => {
    const { database } = testDb();
    const before = make(database, { old: { fields: { title: { type: "text" } } } });
    await (before as any).create("old", { title: "Gone" });
    const cms = make(database);

    expect(await bumps(cms, () => cms.prune())).toBe(true);
    expect(await bumps(cms, () => cms.prune())).toBe(false);
  });
});
