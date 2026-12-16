import { existsSync, readdirSync, readFileSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  type Collection,
  defineCms,
  definePlugin,
  type MediaOptions,
  type Plugin,
} from "../index.ts";
import { local } from "../media/storage/local/index.ts";
import { ipx } from "../media/images/ipx.ts";
import { modifierId } from "../media/images/modifiers.ts";
import type { Modifiers } from "../schema/index.ts";
import { jpeg, png, png300, webp } from "./fixtures.ts";
import { DAY } from "../media/operations/uploads/upload-row.ts";
import { signPart } from "../media/operations/uploads/part-signature.ts";
import { withDatabase } from "../cms/create-cms.ts";
import { regenerateRemote } from "../cli/commands/media.command.ts";
import {
  admin,
  base,
  fastAuth,
  origin,
  setup,
  status,
  testDatabase,
  tmpDir,
  withMedia,
} from "./setup.ts";

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i % 251);
const text = (s: string) => new TextEncoder().encode(s);
const PUBLIC = "public, max-age=86400, s-maxage=3600";
// A URL that tenon serves ends with the version of its media row.
const served = (path: string) =>
  expect.stringMatching(new RegExp(`^${path.replaceAll(".", "\\.")}\\?v=[a-z0-9]+$`));
const anonymous = (m: ReturnType<typeof withMedia>, path: string, headers: HeadersInit = {}) =>
  m.cms.fetch(new Request(`http://localhost/_tenon${path}`, { headers }));
const files = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1));

describe("media collection", () => {
  it("rejects generic writes", async () => {
    const { cms, client } = withMedia();
    await expect(cms.create("media", { filename: "x.txt" })).rejects.toMatchObject({
      errors: { "": expect.stringContaining("media API") },
    });
    await expect(cms.update("media", "x", {})).rejects.toMatchObject({
      errors: expect.any(Object),
    });
    await expect(cms.delete("media", "x")).rejects.toMatchObject({ errors: expect.any(Object) });
    await client.signUp(admin);
    expect(await status(client.create("media" as never, {} as never))).toBe(400);
  });

  it("reads with find and runs no collection or root hooks", async () => {
    const calls: string[] = [];
    const { cms } = withMedia({}, { hooks: { beforeRead: [() => void calls.push("root")] } });
    expect(await cms.find("media")).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("reserves the name", () => {
    const make =
      (o: { collections?: Record<string, Collection>; media?: MediaOptions; plugins?: Plugin[] }) =>
      () =>
        defineCms({ ...base, ...o });
    const media = { storage: local({ dir: tmpDir() }) };
    const collections = { media: { fields: { t: { type: "text" } } } } as const;
    expect(make({ collections, media })).toThrow(/"media" is reserved/);
    expect(make({ collections })).toThrow(/"media" is reserved/);
    expect(make({ plugins: [definePlugin({ name: "media" })] })).toThrow(/invalid plugin name/);
    const owner = definePlugin({ name: "x", collections });
    expect(make({ plugins: [owner] })).toThrow(/"media" is reserved/);
  });
});

describe("cms.media.upload", () => {
  it("uploads in parts and creates the document", async () => {
    const { cms, dir } = withMedia();
    const data = bytes(3000);
    const doc = await cms.media.upload(data, {
      folder: "/a/b/",
      filename: "data.bin",
      mimeType: "application/octet-stream",
    });
    expect(doc).toMatchObject({
      folder: "a/b",
      filename: "data.bin",
      key: "a/b/data.bin",
      mimeType: "application/octet-stream",
      size: 3000,
      url: served("/_tenon/media/files/a/b/data.bin"),
    });
    expect(new Uint8Array(readFileSync(join(dir, "a/b/data.bin")))).toEqual(data);
    expect(await cms.findById("media", doc.id)).toMatchObject({ key: "a/b/data.bin" });
  });

  it("uploads a stream with its size", async () => {
    const { cms, dir } = withMedia();
    const data = bytes(2500);
    await cms.media.upload(new Blob([data]).stream(), {
      filename: "s.bin",
      mimeType: "application/octet-stream",
      size: 2500,
    });
    expect(new Uint8Array(readFileSync(join(dir, "s.bin")))).toEqual(data);
  });

  it("reads the dimensions of an image", async () => {
    const { cms } = withMedia();
    const doc = await cms.media.upload(png, { filename: "a.png", mimeType: "image/png" });
    expect(doc).toMatchObject({ width: 1, height: 1, src: doc.url, srcset: "" });
  });

  it("adds a counter to a taken name", async () => {
    const { cms } = withMedia();
    const up = (filename: string) =>
      cms.media.upload(text("x"), { filename, mimeType: "text/plain" });
    expect((await up("hero.txt")).filename).toBe("hero.txt");
    expect((await up("Hero.TXT")).filename).toBe("Hero-1.TXT");
  });

  it("rejects by size, type and folder, keyed by field", async () => {
    const { cms, dir } = withMedia({ maxSize: 10, accept: ["image/*", "text/plain"] });
    const up = (info: object) =>
      cms.media.upload(text("hello"), { filename: "a.txt", mimeType: "text/plain", ...info });
    await expect(
      cms.media.upload(bytes(11), { filename: "a.txt", mimeType: "text/plain" }),
    ).rejects.toMatchObject({
      errors: { size: expect.any(String) },
    });
    await expect(up({ mimeType: "application/pdf" })).rejects.toMatchObject({
      errors: { mimeType: expect.any(String) },
    });
    await expect(up({ folder: "a/../b" })).rejects.toMatchObject({
      errors: { folder: expect.any(String) },
    });
    await expect(up({ folder: ".variants" })).rejects.toMatchObject({
      errors: { folder: expect.any(String) },
    });
    await expect(up({ filename: ".." })).rejects.toMatchObject({
      errors: { filename: expect.any(String) },
    });
    expect(files(dir)).toEqual([]);
  });

  it("rejects a fake image and leaves no file", async () => {
    const { cms, dir } = withMedia();
    await expect(
      cms.media.upload(text("not a png"), { filename: "a.png", mimeType: "image/png" }),
    ).rejects.toMatchObject({ message: "Not a valid image" });
    expect(files(dir)).toEqual([]);
    expect(await cms.find("media")).toEqual([]);
  });

  it("lets beforeUpload rename, and its throw reserves nothing", async () => {
    let fail = false;
    const { cms, dir } = withMedia({
      hooks: {
        beforeUpload: [
          ({ data }) => {
            if (fail) throw new Error("nope");
            return { ...data, folder: "moved", filename: `x-${data.filename}` };
          },
        ],
      },
    });
    expect(
      await cms.media.upload(text("a"), { filename: "a.txt", mimeType: "text/plain" }),
    ).toMatchObject({
      key: "moved/x-a.txt",
    });
    fail = true;
    await expect(
      cms.media.upload(text("a"), { filename: "b.txt", mimeType: "text/plain" }),
    ).rejects.toThrow("nope");
    expect(files(dir)).toEqual(["moved/x-a.txt"]);
  });

  it("gives afterUpload the bytes, and its throw leaves no document and no file", async () => {
    const seen: string[] = [];
    let fail = false;
    const { cms, dir } = withMedia({
      hooks: {
        afterUpload: [
          async ({ doc, read }) => {
            seen.push(`${doc.filename}:${await new Response(await read()).text()}`);
            if (fail) throw new Error("virus");
          },
        ],
      },
    });
    await cms.media.upload(text("clean"), { filename: "a.txt", mimeType: "text/plain" });
    fail = true;
    await expect(
      cms.media.upload(text("bad"), { filename: "b.txt", mimeType: "text/plain" }),
    ).rejects.toThrow("virus");
    expect(seen).toEqual(["a.txt:clean", "b.txt:bad"]);
    expect(files(dir)).toEqual(["a.txt"]);
    expect((await cms.find("media")).map((d) => d.filename)).toEqual(["a.txt"]);
  });

  it("runs the host's media hooks, then each plugin's in order", async () => {
    const calls: string[] = [];
    const hook = (name: string) => ({ afterUpload: [() => void calls.push(name)] });
    const { cms } = withMedia(
      { hooks: hook("host") },
      {
        plugins: [
          definePlugin({ name: "one", mediaHooks: hook("one") }),
          definePlugin({ name: "two", mediaHooks: hook("two") }),
        ],
      },
    );
    await cms.media.upload(text("a"), { filename: "a.txt", mimeType: "text/plain" });
    expect(calls).toEqual(["host", "one", "two"]);
  });
});

describe("upload routes", () => {
  const json = (body: unknown, method = "POST") => ({
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const start = (f: ReturnType<typeof withMedia>["fetchWithSession"], info: object = {}) =>
    f("/media/uploads", json({ filename: "a.bin", mimeType: "text/plain", size: 2500, ...info }));
  const put = (
    f: ReturnType<typeof withMedia>["fetchWithSession"],
    id: string,
    n: number,
    body: BodyInit,
  ) => f(`/media/uploads/${id}/parts/${n}`, { method: "PUT", body });

  it("uploads through the client with progress per part", async () => {
    const { client, dir } = withMedia();
    await client.signUp(admin);
    const data = bytes(3000);
    const progress: number[] = [];
    const doc = await client.media.upload(
      new File([data], "a b.bin", { type: "application/octet-stream" }),
      {
        folder: "up",
        onProgress: ({ loaded, total }) => {
          expect(total).toBe(3000);
          progress.push(loaded);
        },
      },
    );
    expect(doc).toMatchObject({
      key: "up/a b.bin",
      size: 3000,
      url: served("/_tenon/media/files/up/a%20b.bin"),
    });
    expect(progress).toHaveLength(3);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress.at(-1)).toBe(3000);
    expect(new Uint8Array(readFileSync(join(dir, "up/a b.bin")))).toEqual(data);
  });

  it("needs a session and the user who started the upload", async () => {
    const m = withMedia();
    expect((await start(m.fetchWithSession)).status).toBe(401);
    await m.client.signUp(admin);
    const { id, parts } = await (await start(m.fetchWithSession)).json();
    expect(parts.map((p: { n: number; url: string }) => p.url)).toEqual(
      [1, 2, 3].map((n) => `/_tenon/media/uploads/${id}/parts/${n}`),
    );
    const auth = await m.cms.auth();
    await auth.api.signUpEmail({ body: { name: "B", email: "b@b.co", password: "password123" } });
    const other = setup(m.cms);
    await other.client.signIn({ email: "b@b.co", password: "password123" });
    const otherFetch = (path: string, init?: RequestInit) =>
      other.fetch(`http://localhost/_tenon${path}`, init);
    expect((await put(otherFetch, id, 1, bytes(1024))).status).toBe(404);
    expect((await put(m.fetchWithSession, id, 1, bytes(1024))).status).toBe(200);
  });

  it("rejects a part out of range, too large or too small", async () => {
    const m = withMedia();
    await m.client.signUp(admin);
    const { id } = await (await start(m.fetchWithSession)).json();
    expect((await put(m.fetchWithSession, id, 4, bytes(10))).status).toBe(400);
    expect((await put(m.fetchWithSession, id, 0, bytes(10))).status).toBe(400);
    expect((await put(m.fetchWithSession, id, 1, bytes(1025))).status).toBe(400);
    expect((await put(m.fetchWithSession, id, 1, bytes(1000))).status).toBe(400);
    expect((await put(m.fetchWithSession, id, 3, bytes(452))).status).toBe(200);
  });

  it("deletes the file when the size does not match", async () => {
    const m = withMedia();
    await m.client.signUp(admin);
    const { id } = await (await start(m.fetchWithSession, { size: 2000 })).json();
    await put(m.fetchWithSession, id, 1, bytes(1024));
    const res = await m.fetchWithSession(`/media/uploads/${id}/complete`, json({ parts: [] }));
    expect(res.status).toBe(400);
    expect(files(m.dir)).toEqual([]);
    expect(
      (await m.fetchWithSession(`/media/uploads/${id}/complete`, json({ parts: [] }))).status,
    ).toBe(404);
  });

  it("rejects malformed parts and keeps the upload", async () => {
    const m = withMedia();
    await m.client.signUp(admin);
    const { id } = await (await start(m.fetchWithSession, { size: 1000 })).json();
    await put(m.fetchWithSession, id, 1, bytes(1000));
    const complete = (parts: unknown) =>
      m.fetchWithSession(`/media/uploads/${id}/complete`, json({ parts }));

    for (const parts of [
      "1",
      [null],
      ["1"],
      [{ n: 0, etag: "1" }],
      [{ n: 1.5, etag: "1" }],
      [{ n: 2, etag: "1" }],
      [{ n: 1, etag: 1 }],
      [{ n: 1 }],
    ]) {
      const res = await complete(parts);
      expect(res.status).toBe(400);
      expect(Object.keys((await res.json()).errors)[0]).toMatch(/^parts/);
    }
    expect((await complete([{ n: 1, etag: "1" }])).status).toBe(201);
  });

  it("asks a storage that does not keep its parts for every ETag and keeps the upload", async () => {
    const m = withMedia({
      storage: { ...local({ dir: tmpDir(), partSize: 1024 }), keepsParts: false },
    });
    await m.client.signUp(admin);
    const { id } = await (await start(m.fetchWithSession, { size: 2000 })).json();
    const etags = [];
    for (const [i, size] of [1024, 976].entries())
      etags.push({
        n: i + 1,
        ...(await (await put(m.fetchWithSession, id, i + 1, bytes(size))).json()),
      });
    const complete = (parts: unknown) =>
      m.fetchWithSession(`/media/uploads/${id}/complete`, json({ parts }));

    for (const parts of [[], etags.slice(0, 1)]) {
      const res = await complete(parts);
      expect(res.status).toBe(400);
      expect((await res.json()).errors.parts).toMatch(/ETag/);
    }
    expect((await complete(etags)).status).toBe(201);
  });

  it("reserves the name of an unfinished upload", async () => {
    const m = withMedia();
    await m.client.signUp(admin);
    await start(m.fetchWithSession, { filename: "hero.txt" });
    const doc = await m.client.media.upload(new File(["x"], "hero.txt", { type: "text/plain" }));
    expect(doc.filename).toBe("hero-1.txt");
  });

  it("aborts on a signal and deletes the upload", async () => {
    const m = withMedia();
    await m.client.signUp(admin);
    const controller = new AbortController();
    const upload = m.client.media.upload(new File([bytes(3000)], "a.bin"), {
      signal: controller.signal,
      onProgress: () => controller.abort(),
    });
    await expect(upload).rejects.toThrow();
    expect(files(m.dir)).toEqual([]);
    await expect(m.cms.find("media")).resolves.toEqual([]);
    expect(
      (await m.cms.media.upload(text("x"), { filename: "a.bin", mimeType: "text/plain" })).filename,
    ).toBe("a.bin");
  });

  it("aborts uploads older than a day on the next create", async () => {
    const m = withMedia();
    await m.client.signUp(admin);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() - 25 * 60 * 60 * 1000);
      const { id } = await (await start(m.fetchWithSession, { filename: "old.bin" })).json();
      vi.useRealTimers();
      expect(files(m.dir)).toHaveLength(1);
      await m.cms.media.upload(text("x"), { filename: "new.txt", mimeType: "text/plain" });
      expect(files(m.dir)).toEqual(["new.txt"]);
      expect((await put(m.fetchWithSession, id, 1, bytes(1024))).status).toBe(404);
    } finally {
      vi.useRealTimers();
    }
  });

  it("aborts an upload abandoned for a day on the next clock tick", async () => {
    const m = withMedia();
    await m.client.signUp(admin);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const startedAt = Date.now();
      const { id } = await (await start(m.fetchWithSession, { filename: "old.bin" })).json();
      expect(await m.cms.jobs.run()).toEqual({ ran: 0, next: startedAt + DAY });
      expect(files(m.dir)).toHaveLength(1);

      vi.setSystemTime(startedAt + DAY + 1);
      expect(await m.cms.jobs.run()).toEqual({ ran: 0, next: null });
      expect(files(m.dir)).toEqual([]);
      vi.useRealTimers();
      expect((await put(m.fetchWithSession, id, 1, bytes(1024))).status).toBe(404);
    } finally {
      vi.useRealTimers();
    }
  });

  it("wakes the clock when an upload expires", async () => {
    const wake = vi.fn();
    const database = testDatabase();
    const storage = local({ dir: tmpDir(), partSize: 1024 });
    const s = setup(withDatabase(defineCms({ ...base, media: { storage } }), database, { wake }));
    await s.client.signUp(admin);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const startedAt = Date.now();
      await start((path, init) => s.fetch(`${origin}/_tenon${path}`, init));
      expect(wake).toHaveBeenLastCalledWith(startedAt + DAY);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists folders with their parents", async () => {
    const m = withMedia();
    await m.cms.media.upload(text("x"), {
      folder: "a/b",
      filename: "x.txt",
      mimeType: "text/plain",
    });
    await m.cms.media.upload(text("x"), { folder: "c", filename: "x.txt", mimeType: "text/plain" });
    await m.cms.media.upload(text("x"), { filename: "x.txt", mimeType: "text/plain" });
    expect(await m.client.media.folders()).toEqual(["a", "a/b", "c"]);
  });

  it("has no media routes with media: false", async () => {
    const { client, fetch } = setup(defineCms({ ...base, media: false }));
    await client.signUp(admin);
    const at = (path: string, init?: RequestInit) => fetch(`http://localhost/_tenon${path}`, init);
    expect((await at("/media/uploads", json({}))).status).toBe(404);
    expect((await at("/media/folders")).status).toBe(404);
  });
});

// A provider that builds readable URLs and records renders.
function spy() {
  const renders: string[] = [];
  return {
    renders,
    provider: {
      getImage: (src: { key: string }, m: Modifiers) => ({
        url: `/img/${modifierId(m)}/${src.key}`,
      }),
      render: async (key: string, m: Modifiers) => {
        renders.push(`${modifierId(m)}/${key}`);
        return { data: text(`rendered ${modifierId(m)}`), mimeType: "image/webp" };
      },
    },
  };
}

describe("image and file fields", () => {
  const images = { provider: spy().provider, sizes: [100, 200] };
  const setupFields = async () => {
    const m = withMedia({ images });
    const image = await m.cms.media.upload(png300, { filename: "hero.png", mimeType: "image/png" });
    const pdf = await m.cms.media.upload(text("%PDF"), {
      filename: "a.pdf",
      mimeType: "application/pdf",
    });
    return { ...m, image, pdf };
  };

  it("checks ids, types and sizes on write", async () => {
    const { cms, image, pdf } = await setupFields();
    const big = await cms.media.upload(bytes(3000), {
      filename: "big.pdf",
      mimeType: "application/pdf",
    });
    const fails = (data: Record<string, unknown>, path: string) =>
      expect(cms.create("posts", data)).rejects.toMatchObject({
        errors: { [path]: expect.any(String) },
      });
    await fails({ hero: "nope" }, "hero");
    await fails({ hero: pdf.id }, "hero");
    await fails({ gallery: [image.id, pdf.id] }, "gallery");
    await fails({ attachment: image.id }, "attachment");
    await fails({ attachment: big.id }, "attachment");
    await expect(
      cms.create("posts", { hero: image.id, gallery: [image.id], attachment: pdf.id }),
    ).resolves.toMatchObject({ hero: image.id });
  });

  it("reads ids with populate: false and images with src and srcset per field", async () => {
    const { cms, image, pdf } = await setupFields();
    const post = await cms.create("posts", { hero: image.id, og: image.id, attachment: pdf.id });
    expect(await cms.findById("posts", post.id, { populate: false })).toMatchObject({
      hero: image.id,
      og: image.id,
    });
    const read = await cms.findById("posts", post.id);
    expect(read?.hero).toMatchObject({
      id: image.id,
      url: served("/_tenon/media/files/hero.png"),
      width: 300,
      height: 200,
      src: "/img/f_webp&q_85&w_200/hero.png",
      srcset: "/img/f_webp&q_85&w_100/hero.png 100w, /img/f_webp&q_85&w_200/hero.png 200w",
    });
    expect(read?.og).toMatchObject({
      src: "/img/f_webp&q_50&w_150/hero.png",
      srcset: "/img/f_webp&q_50&w_150/hero.png 150w",
    });
    expect(read?.attachment).toMatchObject({ url: served("/_tenon/media/files/a.pdf") });
    expect(read?.attachment).not.toHaveProperty("src");
  });

  it("keeps the whole image under select and populate paths", async () => {
    const { cms, client, image } = await setupFields();
    const post = await cms.create("posts", { hero: image.id, title: "x" });
    const read = await cms.findById("posts", post.id, { select: { hero: true } });
    expect(read).toEqual({
      id: post.id,
      hero: expect.objectContaining({ src: expect.any(String) }),
    });
    expect(
      await client.findById("posts", post.id, { populate: { hero: true }, select: { hero: true } }),
    ).toEqual({
      id: post.id,
      hero: expect.objectContaining({ url: served("/_tenon/media/files/hero.png") }),
    });
  });

  it("decorates reads of the media collection with the global options", async () => {
    const { cms, client } = await setupFields();
    const [pdf, image] = await cms.find("media");
    expect(image).toMatchObject({
      srcset: expect.stringContaining("100w"),
      url: expect.any(String),
    });
    expect(pdf).toMatchObject({ url: served("/_tenon/media/files/a.pdf") });
    expect((await client.find("media"))[1]).toMatchObject({
      srcset: expect.stringContaining("100w"),
    });
  });
});

describe("serving", () => {
  it("streams files with ranges", async () => {
    const m = withMedia();
    await m.cms.media.upload(bytes(3000), {
      folder: "a b",
      filename: "x.bin",
      mimeType: "application/octet-stream",
    });
    const res = await m.fetchWithSession("/media/files/a%20b/x.bin");
    expect(res.status).toBe(200);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "application/octet-stream",
      "content-length": "3000",
      "accept-ranges": "bytes",
      "x-content-type-options": "nosniff",
    });
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes(3000));
    const range = await m.fetchWithSession("/media/files/a%20b/x.bin", {
      headers: { range: "bytes=0-9" },
    });
    expect(range.status).toBe(206);
    expect(range.headers.get("content-range")).toBe("bytes 0-9/3000");
    expect(new Uint8Array(await range.arrayBuffer())).toEqual(bytes(10));
    const tail = await m.fetchWithSession("/media/files/a%20b/x.bin", {
      headers: { range: "bytes=-5" },
    });
    expect(tail.headers.get("content-range")).toBe("bytes 2995-2999/3000");
    const bad = await m.fetchWithSession("/media/files/a%20b/x.bin", {
      headers: { range: "bytes=999999-" },
    });
    expect(bad.status).toBe(416);
    expect(bad.headers.get("content-range")).toBe("bytes */3000");
    expect((await m.fetchWithSession("/media/files/nope.bin")).status).toBe(404);
  });

  it("serves files without a session and sandboxes them", async () => {
    const m = withMedia();
    await m.cms.media.upload(text("<script>alert(1)</script>"), {
      filename: "x.html",
      mimeType: "text/html",
    });
    const res = await m.cms.fetch(new Request("http://localhost/_tenon/media/files/x.html"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
  });

  // A CDN then absorbs the reads of a private bucket. Keys come back after a delete, so the cache MUST expire.
  it("lets browsers keep public files and variants for a day and shared caches for an hour", async () => {
    const { provider } = spy();
    const m = withMedia({ images: { provider, sizes: [100] } });
    await m.cms.media.upload(png300, { filename: "x.png", mimeType: "image/png" });
    for (const path of ["/media/files/x.png", "/media/img/w_100&f_webp&q_85/x.png"]) {
      const res = await m.cms.fetch(new Request(`http://localhost/_tenon${path}`));
      expect(res.headers.get("cache-control")).toBe(PUBLIC);
    }
  });

  it("keeps files behind a read rule out of shared caches", async () => {
    const m = withMedia({ access: { read: () => true } });
    await m.cms.media.upload(text("x"), { filename: "x.txt", mimeType: "text/plain" });
    const res = await m.cms.fetch(new Request("http://localhost/_tenon/media/files/x.txt"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("answers 304 without a storage read when If-None-Match names the file's ETag", async () => {
    const storage = local({ dir: tmpDir(), partSize: 1024 });
    const m = withMedia({ storage });
    await m.cms.media.upload(bytes(3000), {
      filename: "x.bin",
      mimeType: "application/octet-stream",
    });
    const etag = (await anonymous(m, "/media/files/x.bin")).headers.get("etag")!;
    expect(etag).toMatch(/^"[^",]+"$/);

    const reads = vi.spyOn(storage, "get");
    for (const sent of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
      const res = await anonymous(m, "/media/files/x.bin", {
        "if-none-match": sent,
        range: "bytes=0-9",
      });
      expect(res.status).toBe(304);
      expect(await res.text()).toBe("");
      expect(res.headers.get("etag")).toBe(etag);
      expect(res.headers.get("cache-control")).toBe(PUBLIC);
    }
    expect(reads).not.toHaveBeenCalled();

    const other = await anonymous(m, "/media/files/x.bin", { "if-none-match": '"other"' });
    expect(other.status).toBe(200);
    expect(other.headers.get("etag")).toBe(etag);
    expect(new Uint8Array(await other.arrayBuffer())).toEqual(bytes(3000));
    const part = await anonymous(m, "/media/files/x.bin", { range: "bytes=0-9" });
    expect(part.status).toBe(206);
    expect(part.headers.get("etag")).toBe(etag);
  });

  it("gives another file at the same key a new ETag", async () => {
    const m = withMedia();
    const upload = (content: string) =>
      m.cms.media.upload(text(content), { filename: "x.txt", mimeType: "text/plain" });
    const first = await upload("one");
    const etag = (await anonymous(m, "/media/files/x.txt")).headers.get("etag")!;

    await m.cms.media.delete(first.id);
    await upload("two");
    const res = await anonymous(m, "/media/files/x.txt", { "if-none-match": etag });
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).not.toBe(etag);
    expect(await res.text()).toBe("two");
  });

  it("gives another file at the same key a new URL, and serves both URLs", async () => {
    const m = withMedia();
    const upload = (content: string) =>
      m.cms.media.upload(text(content), { filename: "x.txt", mimeType: "text/plain" });
    const first = await upload("one");

    await m.cms.media.delete(first.id);
    const second = await upload("two");
    expect(second.key).toBe(first.key);
    expect(second.url).not.toBe(first.url);

    for (const url of [first.url, second.url]) {
      const res = await m.fetch(origin + url);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe("two");
    }
  });

  it("revalidates a variant by its own ETag without rendering or reading it", async () => {
    const { provider, renders } = spy();
    const storage = local({ dir: tmpDir(), partSize: 1024 });
    const m = withMedia({ storage, images: { provider, sizes: [100, 200] } });
    await m.cms.media.upload(png300, { filename: "x.png", mimeType: "image/png" });
    const small = await anonymous(m, "/media/img/w_100&q_85&f_webp/x.png");
    const etag = small.headers.get("etag")!;
    expect(etag).toMatch(/^W\/"[^",]+"$/);
    const original = (await anonymous(m, "/media/files/x.png")).headers.get("etag");
    const large = (await anonymous(m, "/media/img/w_200&q_85&f_webp/x.png")).headers.get("etag");
    expect(new Set([etag, original, large]).size).toBe(3);

    const reads = vi.spyOn(storage, "get");
    const res = await anonymous(m, "/media/img/w_100&q_85&f_webp/x.png", {
      "if-none-match": etag,
    });
    expect(res.status).toBe(304);
    expect(res.headers.get("etag")).toBe(etag);
    expect(res.headers.get("cache-control")).toBe(PUBLIC);
    expect(reads).not.toHaveBeenCalled();
    expect(renders).toHaveLength(2);

    const mismatch = await anonymous(m, "/media/img/w_100&q_85&f_webp/x.png", {
      "if-none-match": large!,
    });
    expect(mismatch.status).toBe(200);
    expect(await mismatch.text()).toBe("rendered f_webp&q_85&w_100");
  });

  it("checks the read rule before it answers 304, and keeps the file private", async () => {
    const m = withMedia({ access: { read: ({ user }) => !!user } });
    await m.cms.media.upload(text("x"), { filename: "x.txt", mimeType: "text/plain" });
    expect((await anonymous(m, "/media/files/x.txt", { "if-none-match": "*" })).status).toBe(401);

    await m.client.signUp(admin);
    const etag = (await m.fetchWithSession("/media/files/x.txt")).headers.get("etag")!;
    expect(etag).toBeTruthy();
    expect((await anonymous(m, "/media/files/x.txt", { "if-none-match": etag })).status).toBe(401);
    const res = await m.fetchWithSession("/media/files/x.txt", {
      headers: { "if-none-match": etag },
    });
    expect(res.status).toBe(304);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("renders a variant once and serves it from storage after", async () => {
    const { provider, renders } = spy();
    const m = withMedia({ images: { provider, sizes: [100, 200] } });
    await m.cms.media.upload(png300, { folder: "a", filename: "x.png", mimeType: "image/png" });
    const get = () => m.fetchWithSession("/media/img/w_100&q_85&f_webp/a/x.png");
    for (const _ of [1, 2]) {
      const res = await get();
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(await res.text()).toBe("rendered f_webp&q_85&w_100");
    }
    expect(renders).toEqual(["f_webp&q_85&w_100/a/x.png"]);
    expect(files(m.dir)).toContain(".variants/a/x.png/f_webp&q_85&w_100");
  });

  it("rejects modifiers outside the allowlist, unknown keys and non-images", async () => {
    const { provider } = spy();
    const m = withMedia({ images: { provider, sizes: [100] } });
    await m.cms.media.upload(png300, { filename: "x.png", mimeType: "image/png" });
    await m.cms.media.upload(text("%PDF"), { filename: "x.pdf", mimeType: "application/pdf" });
    expect((await m.fetchWithSession("/media/img/w_999&f_webp&q_85/x.png")).status).toBe(400);
    expect((await m.fetchWithSession("/media/img/bogus/x.png")).status).toBe(400);
    expect((await m.fetchWithSession("/media/img/w_100&f_webp&q_85/nope.png")).status).toBe(404);
    expect((await m.fetchWithSession("/media/img/w_100&f_webp&q_85/x.pdf")).status).toBe(404);
  });

  it("serves no /img route without render", async () => {
    const m = withMedia({ images: { provider: { getImage: () => ({ url: "" }) } } });
    await m.client.signUp(admin);
    expect((await m.fetchWithSession("/media/img/w_320&f_webp&q_85/x.png")).status).toBe(404);
  });

  it("prerenders every allowed variant and logs failures", async () => {
    const { provider, renders } = spy();
    const failing = {
      ...provider,
      prerender: true,
      render: async (key: string, mods: Modifiers) => {
        if (mods.width === 200) throw new Error("boom");
        return provider.render(key, mods);
      },
    };
    const m = withMedia({ images: { provider: failing, sizes: [100, 200] } });
    const error = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const doc = await m.cms.media.upload(png300, { filename: "x.png", mimeType: "image/png" });
    expect(error).toHaveBeenCalledWith(expect.stringContaining("Rendering"));
    error.mockRestore();
    expect(doc.filename).toBe("x.png");
    expect(renders).toContain("f_webp&q_85&w_100/x.png");
    expect(renders).toContain("f_webp&q_50&w_150/x.png");
    expect(files(m.dir)).toContain(".variants/x.png/f_webp&q_85&w_100");
    expect(files(m.dir)).not.toContain(".variants/x.png/f_webp&q_85&w_200");
  });

  it("gives images above images.maxSize no variants", async () => {
    const { provider } = spy();
    const m = withMedia({ images: { provider, sizes: [100], maxSize: 100 } });
    const doc = await m.cms.media.upload(png300, { filename: "x.png", mimeType: "image/png" });
    expect(doc).toMatchObject({ src: doc.url, srcset: "" });
    expect((await m.fetchWithSession("/media/img/w_100&f_webp&q_85/x.png")).status).toBe(404);
  });

  it("gives images above the provider's maxSize no variants, whatever images.maxSize says", async () => {
    const { provider } = spy();
    const m = withMedia({
      images: { provider: { ...provider, maxSize: 100 }, sizes: [100], maxSize: 10_000 },
    });
    const doc = await m.cms.media.upload(png300, { filename: "x.png", mimeType: "image/png" });
    expect(doc).toMatchObject({ src: doc.url, srcset: "" });
    expect((await m.fetchWithSession("/media/img/w_100&f_webp&q_85/x.png")).status).toBe(404);
  });
});

describe("moves and deletes", () => {
  // `local()` whose `move` or `delete` fail on demand.
  function flaky() {
    const dir = tmpDir();
    const store = local({ dir, partSize: 1024 });
    const fail = { move: false, delete: false };
    const storage = {
      ...store,
      move: async (from: string, to: string) => {
        if (fail.move) throw new Error("disk full");
        return store.move(from, to);
      },
      delete: async (key: string) => {
        if (fail.delete) throw new Error("disk gone");
        return store.delete(key);
      },
    };
    return { dir, fail, storage };
  }
  const upload = (cms: ReturnType<typeof withMedia>["cms"], filename: string, folder = "") =>
    cms.media.upload(filename.endsWith(".png") ? png300 : text(filename), {
      folder,
      filename,
      mimeType: filename.endsWith(".png") ? "image/png" : "text/plain",
    });

  it("changes alt with change hooks and no move", async () => {
    const calls: string[] = [];
    const m = withMedia({
      hooks: {
        beforeChange: [({ data }) => (calls.push("beforeChange"), { alt: `${data.alt}!` })],
        afterChange: [
          ({ doc, previousDoc }) => void calls.push(`afterChange:${previousDoc.alt}>${doc.alt}`),
        ],
        beforeMove: [() => void calls.push("beforeMove")],
      },
    });
    const doc = await upload(m.cms, "a.txt");
    expect(await m.cms.media.update(doc.id, { alt: "Hi" })).toMatchObject({
      alt: "Hi!",
      key: "a.txt",
    });
    expect(calls).toEqual(["beforeChange", "afterChange:undefined>Hi!"]);
    expect(files(m.dir)).toEqual(["a.txt"]);
    expect(await m.cms.media.update("nope", { alt: "x" })).toBeUndefined();
  });

  it("moves the file and its variants on rename", async () => {
    const calls: string[] = [];
    const { provider } = spy();
    const m = withMedia({
      images: { provider, sizes: [100] },
      hooks: {
        beforeMove: [({ from, to }) => void calls.push(`before:${from}>${to}`)],
        afterMove: [({ from, to, doc }) => void calls.push(`after:${from}>${to}:${doc.key}`)],
      },
    });
    const doc = await upload(m.cms, "a.png", "x");
    await m.fetchWithSession("/media/img/f_webp&q_85&w_100/x/a.png");
    const moved = await m.cms.media.update(doc.id, { folder: "y/z", filename: "b.png" });
    expect(moved).toMatchObject({ key: "y/z/b.png", url: served("/_tenon/media/files/y/z/b.png") });
    expect(files(m.dir).sort()).toEqual([".variants/y/z/b.png/f_webp&q_85&w_100", "y/z/b.png"]);
    expect(calls).toEqual(["before:x/a.png>y/z/b.png", "after:x/a.png>y/z/b.png:y/z/b.png"]);
  });

  it("rejects a taken name, and beforeMove can block", async () => {
    let block = false;
    const m = withMedia({
      hooks: {
        beforeMove: [
          () => {
            if (block) throw new Error("locked");
          },
        ],
      },
    });
    await upload(m.cms, "hero.txt");
    const other = await upload(m.cms, "b.txt");
    await expect(m.cms.media.update(other.id, { filename: "Hero.TXT" })).rejects.toMatchObject({
      errors: { filename: "Already used" },
    });
    expect((await m.cms.media.update(other.id, { filename: "B.txt" }))?.key).toBe("B.txt");
    block = true;
    await expect(m.cms.media.update(other.id, { filename: "c.txt" })).rejects.toThrow("locked");
    expect(files(m.dir).sort()).toEqual(["B.txt", "hero.txt"]);
  });

  it("changes nothing when storage fails, and moves back when the update fails", async () => {
    const { dir, fail, storage } = flaky();
    let failAfter = false;
    const m = withMedia({
      storage,
      hooks: {
        afterMove: [
          () => {
            if (failAfter) throw new Error("db");
          },
        ],
      },
    });
    const doc = await upload(m.cms, "a.txt");
    fail.move = true;
    await expect(m.cms.media.update(doc.id, { filename: "b.txt" })).rejects.toThrow("disk full");
    fail.move = false;
    failAfter = true;
    await expect(m.cms.media.update(doc.id, { filename: "b.txt" })).rejects.toThrow("db");
    expect(files(dir)).toEqual(["a.txt"]);
    expect((await m.cms.findById("media", doc.id))?.key).toBe("a.txt");
  });

  it("renames folders, reports failures, and finishes on a second call", async () => {
    const m = withMedia();
    await upload(m.cms, "x.txt", "a");
    await upload(m.cms, "y.txt", "a/c");
    const blocker = await upload(m.cms, "x.txt", "b");
    await m.client.signUp(admin);
    expect(await status(m.client.media.renameFolder("a", "a/c/d"))).toBe(400);
    const first = await m.client.media.renameFolder("/a/", "b");
    expect(first).toMatchObject({ moved: 1, failed: [{ message: "Already used" }] });
    expect(files(m.dir).sort()).toEqual(["a/x.txt", "b/c/y.txt", "b/x.txt"]);
    await m.cms.media.update(blocker.id, { filename: "z.txt" });
    expect(await m.cms.media.renameFolder("a", "b")).toEqual({ moved: 1, failed: [] });
    expect(files(m.dir).sort()).toEqual(["b/c/y.txt", "b/x.txt", "b/z.txt"]);
    expect(await m.client.media.folders()).toEqual(["b", "b/c"]);
  });

  it("rejects a folder rename to a non-string", async () => {
    const m = withMedia();
    await upload(m.cms, "x.txt", "a");
    await m.client.signUp(admin);

    expect(await status(m.client.media.renameFolder("a", 5 as never))).toBe(400);
    expect(files(m.dir)).toEqual(["a/x.txt"]);
  });

  it("reports an unexpected storage error of a folder rename without its message", async () => {
    const { fail, storage } = flaky();
    const m = withMedia({ storage });
    await upload(m.cms, "x.txt", "a");
    await m.client.signUp(admin);
    fail.move = true;
    const log = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    const result = await m.client.media.renameFolder("a", "b");

    expect(log).toHaveBeenCalledWith(expect.stringContaining("disk full"));
    log.mockRestore();
    expect(result).toMatchObject({ moved: 0, failed: [{ message: "Could not move the file" }] });
  });

  it("deletes the document, then the file and its variants, then runs afterDelete", async () => {
    const { provider } = spy();
    let block = true;
    const seen: boolean[] = [];
    const m = withMedia({
      images: { provider, sizes: [100] },
      hooks: {
        beforeDelete: [
          () => {
            if (block) throw new Error("keep");
          },
        ],
        afterDelete: [({ doc }) => void seen.push(existsSync(join(m.dir, doc.key)))],
      },
    });
    const doc = await upload(m.cms, "a.png");
    await m.fetchWithSession("/media/img/f_webp&q_85&w_100/a.png");
    await expect(m.cms.media.delete(doc.id)).rejects.toThrow("keep");
    block = false;
    await m.client.signUp(admin);
    expect(await m.client.media.delete(doc.id)).toBeNull();
    expect(files(m.dir)).toEqual([]);
    expect(seen).toEqual([false]);
    expect(await m.cms.find("media")).toEqual([]);
  });

  it("logs a failed storage delete and still deletes", async () => {
    const { dir, fail, storage } = flaky();
    const m = withMedia({ storage });
    const doc = await upload(m.cms, "a.txt");
    fail.delete = true;
    const error = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await m.cms.media.delete(doc.id);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("Deleting"));
    error.mockRestore();
    expect(await m.cms.find("media")).toEqual([]);
    expect(files(dir)).toEqual(["a.txt"]);
  });

  it("applies onDelete: restrict by default, set-null where set", async () => {
    const m = withMedia();
    const image = await upload(m.cms, "a.png");
    const post = await m.cms.create("posts", { hero: image.id, og: image.id, gallery: [image.id] });
    await m.client.signUp(admin);
    const error = await m.client.media.delete(image.id).catch((e) => e);
    expect(error.status).toBe(409);
    expect(error.body.references).toEqual([{ collection: "posts", id: post.id }]);
    await m.cms.update("posts", post.id, { hero: null });
    await m.cms.media.delete(image.id);
    expect(await m.cms.findById("posts", post.id, { populate: false })).toMatchObject({
      og: null,
      gallery: [],
    });
    expect(files(m.dir)).toEqual([]);
  });

  it("changes alt over HTTP and 404s an unknown id", async () => {
    const m = withMedia();
    const doc = await upload(m.cms, "a.txt");
    await m.client.signUp(admin);
    expect(await m.client.media.update(doc.id, { alt: "x" })).toMatchObject({ alt: "x" });
    expect(await status(m.client.media.update("nope", { alt: "x" }))).toBe(404);
  });

  it("rejects alt, filename and folder that are not strings", async () => {
    const m = withMedia();
    const doc = await upload(m.cms, "a.txt");
    await m.client.signUp(admin);

    for (const data of [{ folder: null }, { folder: 5 }, { filename: 5 }, { alt: 5 }])
      expect(await status(m.client.media.update(doc.id, data as never))).toBe(400);
    expect(await m.client.media.update(doc.id, { alt: null })).toMatchObject({ key: "a.txt" });
  });
});

describe("default media", () => {
  it("uses local storage in ./.uploads and serves originals", async () => {
    const { defaultMedia } = await import("../media/default.ts");
    const { createMediaCore } = await import("../media/runtime/create-media-core.ts");
    const media = createMediaCore(defaultMedia(false)!, {
      collections: {},
      globals: {},
      blocks: {},
    });
    expect(media.storage.url("a.png")).toBe("/_tenon/media/files/a.png");
    const key = `test-${crypto.randomUUID()}.txt`;
    await media.storage.put(key, text("x"), "text/plain");
    expect(existsSync(join(process.cwd(), ".uploads", key))).toBe(true);
    await media.storage.delete(key);
    rmdirSync(join(process.cwd(), ".uploads"));
    expect(media.images).toBeUndefined();
  });

  it("is on without a media option and with media: true, off with media: false", () => {
    expect(defineCms({ ...base }).schema.collections).toHaveProperty("media");
    expect(defineCms({ ...base, media: true }).schema.collections).toHaveProperty("media");
    expect(defineCms({ ...base, media: false }).schema.collections).not.toHaveProperty("media");
  });

  it("throws for local, ipx and media: true on Cloudflare Workers", async () => {
    const workerd = await import("../media/workerd.ts");
    expect(() => workerd.local({ dir: "x" })).toThrow(/does not run on Cloudflare Workers/);
    expect(() => workerd.ipx()).toThrow(/does not run on Cloudflare Workers/);
    expect(() => workerd.defaultMedia(true)).toThrow(/`media: true`/);
    expect(workerd.defaultMedia(false)).toBeUndefined();
  });
});

describe("regenerate", () => {
  // A stale variant from an older config, and one allowed variant that is missing.
  const setupStale = async (prerender: boolean) => {
    const { provider, renders } = spy();
    const m = withMedia({ images: { provider: { ...provider, prerender }, sizes: [100, 200] } });
    const doc = await m.cms.media.upload(png300, {
      folder: "a",
      filename: "x.png",
      mimeType: "image/png",
    });
    const storage = local({ dir: m.dir });
    await storage.put(".variants/a/x.png/f_webp&q_10&w_999", text("old"), "image/webp");
    await storage.delete(".variants/a/x.png/f_webp&q_85&w_200");
    renders.length = 0;
    return { ...m, doc, renders, storage };
  };
  const variants = (dir: string) =>
    files(dir)
      .filter((f) => f.startsWith(".variants/"))
      .sort();
  const json = (body: object): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });

  it("removes stale variants and renders missing ones with prerender", async () => {
    const m = await setupStale(true);
    expect(await m.cms.media.regenerate(m.doc.id)).toEqual({ rendered: 1, removed: 1 });
    expect(m.renders).toEqual(["f_webp&q_85&w_200/a/x.png"]);
    expect(variants(m.dir)).not.toContain(".variants/a/x.png/f_webp&q_10&w_999");
    expect(variants(m.dir)).toContain(".variants/a/x.png/f_webp&q_85&w_200");
  });

  it("re-renders every variant with force", async () => {
    const m = await setupStale(true);
    const before = variants(m.dir).length;
    const result = await m.cms.media.regenerate(m.doc.id, { force: true });
    expect(result?.removed).toBe(1);
    expect(result?.rendered).toBe(m.renders.length);
    expect(m.renders).toContain("f_webp&q_85&w_100/a/x.png");
    expect(variants(m.dir)).toHaveLength(before);
  });

  it("only cleans up without prerender; force deletes every variant", async () => {
    const m = await setupStale(false);
    await m.fetchWithSession("/media/img/f_webp&q_85&w_100/a/x.png");
    expect(await m.cms.media.regenerate(m.doc.id)).toEqual({ rendered: 0, removed: 1 });
    expect(variants(m.dir)).toEqual([".variants/a/x.png/f_webp&q_85&w_100"]);
    expect(await m.cms.media.regenerate(m.doc.id, { force: true })).toEqual({
      rendered: 0,
      removed: 1,
    });
    expect(variants(m.dir)).toEqual([]);
  });

  it("regenerates every image and removes variants of missing files", async () => {
    const m = await setupStale(true);
    await m.storage.put(".variants/gone.png/f_webp&q_85&w_100", text("old"), "image/webp");
    expect(await m.cms.media.regenerate()).toEqual({ rendered: 1, removed: 2 });
    expect(variants(m.dir).some((f) => f.includes("gone.png"))).toBe(false);
  });

  it("moves and deletes every listed variant, stale ones too", async () => {
    const m = await setupStale(true);
    await m.cms.media.update(m.doc.id, { folder: "b" });
    expect(variants(m.dir)).toContain(".variants/b/x.png/f_webp&q_10&w_999");
    await m.cms.media.delete(m.doc.id);
    expect(files(m.dir)).toEqual([]);
  });

  it("has a route per file and tells /schema, 404 without render", async () => {
    const m = await setupStale(true);
    await m.client.signUp(admin);
    expect((await m.client.getSchema()).media).toEqual({ thumbnails: false });
    const res = await m.fetchWithSession(`/media/${m.doc.id}/regenerate`, json({ force: false }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rendered: 1, removed: 1 });
    expect(await m.client.media.regenerate(m.doc.id, { force: true })).toMatchObject({
      removed: 0,
    });
    expect((await m.fetchWithSession("/media/nope/regenerate", json({}))).status).toBe(404);
    const plain = withMedia({ images: { provider: { getImage: () => ({ url: "" }) } } });
    await plain.client.signUp(admin);
    expect((await plain.client.getSchema()).media).toEqual({ thumbnails: false });
    const doc = await plain.cms.media.upload(png300, { filename: "x.png", mimeType: "image/png" });
    expect((await plain.fetchWithSession(`/media/${doc.id}/regenerate`, json({}))).status).toBe(
      404,
    );
  });
});

describe("regenerate of a deployed instance", () => {
  const upload = (m: ReturnType<typeof withMedia>, filename: string) =>
    m.cms.media.upload(png300, { folder: "a", filename, mimeType: "image/png" });
  const prerendering = () => {
    const { provider, renders } = spy();
    const m = withMedia({ images: { provider: { ...provider, prerender: true }, sizes: [100] } });
    return { ...m, renders, storage: local({ dir: m.dir }) };
  };

  it("brings every file in line through the client, and reports each one", async () => {
    const m = prerendering();
    await upload(m, "x.png");
    await upload(m, "y.png");
    await m.storage.put(".variants/a/x.png/f_webp&q_10&w_999", text("old"), "image/webp");
    await m.storage.delete(".variants/a/y.png/f_webp&q_85&w_100");
    await m.client.signUp(admin);

    const progress: [number, number][] = [];
    const result = await regenerateRemote(m.client, false, (done, total) =>
      progress.push([done, total]),
    );

    expect(result).toMatchObject({ rendered: 1, removed: 1 });
    expect(progress).toEqual([
      [1, 2],
      [2, 2],
    ]);
    expect(files(m.dir)).toContain(".variants/a/y.png/f_webp&q_85&w_100");
    expect(files(m.dir)).not.toContain(".variants/a/x.png/f_webp&q_10&w_999");
  });

  it("renders every variant again with force", async () => {
    const m = prerendering();
    await upload(m, "x.png");
    await m.client.signUp(admin);
    m.renders.length = 0;

    const result = await regenerateRemote(m.client, true);

    expect(result.rendered).toBe(m.renders.length);
    expect(m.renders).toContain("f_webp&q_85&w_100/a/x.png");
  });

  it("has nothing to do in an empty library", async () => {
    const m = prerendering();
    await m.client.signUp(admin);
    expect(await regenerateRemote(m.client, false)).toMatchObject({ rendered: 0, removed: 0 });
  });

  it("refuses a caller without a session", async () => {
    const m = prerendering();
    await upload(m, "x.png");
    await m.storage.put(".variants/a/x.png/f_webp&q_10&w_999", text("old"), "image/webp");

    await expect(regenerateRemote(m.client, false)).rejects.toMatchObject({ status: 401 });
    expect(files(m.dir)).toContain(".variants/a/x.png/f_webp&q_10&w_999");
  });

  it("says so when the provider stores no variants, or the media library is off", async () => {
    const plain = withMedia({ images: { provider: { getImage: () => ({ url: "" }) } } });
    await upload(plain, "x.png");
    await plain.client.signUp(admin);
    await expect(regenerateRemote(plain.client, false)).rejects.toThrow("stores no variants");

    const off = setup(defineCms({ ...base, media: false, database: testDatabase() }));
    await off.client.signUp(admin);
    await expect(regenerateRemote(off.client as never, false)).rejects.toThrow("media: false");
  });
});

describe("admin thumbnails without an image provider", () => {
  const upload = (m: ReturnType<typeof withMedia>) =>
    m.cms.media.upload(png300, { folder: "a", filename: "x.png", mimeType: "image/png" });
  const blob = (data: Uint8Array) => new Blob([data as BlobPart], { type: "image/webp" });

  it("serves the original until a thumbnail is stored, then the thumbnail", async () => {
    const m = withMedia();
    const doc = await upload(m);
    expect(doc.thumbnail).toEqual(served("/_tenon/media/thumbnail/a/x.png"));
    const before = await m.fetchWithSession("/media/thumbnail/a/x.png");
    expect(before.status).toBe(302);
    expect(before.headers.get("location")).toBe("/_tenon/media/files/a/x.png");

    await m.client.signUp(admin);
    await m.client.media.setThumbnail(doc.id, blob(webp));
    const after = await m.fetchWithSession("/media/thumbnail/a/x.png");
    expect(after.headers.get("content-type")).toBe("image/webp");
    expect(new Uint8Array(await after.arrayBuffer())).toEqual(webp);
  });

  it("revalidates a thumbnail until another one replaces it", async () => {
    const m = withMedia();
    const doc = await upload(m);
    await m.client.signUp(admin);
    await m.client.media.setThumbnail(doc.id, blob(webp));
    const etag = (await m.fetchWithSession("/media/thumbnail/a/x.png")).headers.get("etag")!;
    expect(etag).toBeTruthy();
    const get = () =>
      m.fetchWithSession("/media/thumbnail/a/x.png", { headers: { "if-none-match": etag } });
    const same = await get();
    expect(same.status).toBe(304);
    expect(same.headers.get("etag")).toBe(etag);

    await m.client.media.setThumbnail(doc.id, new Blob([jpeg as BlobPart], { type: "image/jpeg" }));
    const replaced = await get();
    expect(replaced.status).toBe(200);
    expect(replaced.headers.get("etag")).not.toBe(etag);
    expect(new Uint8Array(await replaced.arrayBuffer())).toEqual(jpeg);
  });

  it("accepts only a small WebP or JPEG thumbnail of a raster image", async () => {
    const m = withMedia();
    const doc = await upload(m);
    const pdf = await m.cms.media.upload(text("%PDF-1.4"), {
      filename: "x.pdf",
      mimeType: "application/pdf",
    });
    const invalid = { errors: { "": expect.any(String) } };
    await expect(m.cms.media.setThumbnail(doc.id, png)).rejects.toMatchObject(invalid);
    await expect(m.cms.media.setThumbnail(doc.id, bytes(300 * 1024))).rejects.toMatchObject(
      invalid,
    );
    await expect(m.cms.media.setThumbnail(pdf.id, webp)).rejects.toMatchObject(invalid);
    expect(await m.cms.media.setThumbnail("nope", webp)).toBeUndefined();
    expect(await m.cms.media.setThumbnail(doc.id, jpeg)).toMatchObject({ id: doc.id });
  });

  it("needs the update rule", async () => {
    const m = withMedia({ access: { update: () => false } });
    const doc = await upload(m);
    await m.client.signUp(admin);
    expect(await status(m.client.media.setThumbnail(doc.id, blob(webp)))).toBe(403);
  });

  it("moves and deletes the thumbnail with its file", async () => {
    const m = withMedia();
    const doc = await upload(m);
    await m.cms.media.setThumbnail(doc.id, webp);
    await m.cms.media.update(doc.id, { folder: "b" });
    expect(files(m.dir)).toContain(".variants/b/x.png/thumbnail");
    await m.cms.media.delete(doc.id);
    expect(files(m.dir)).toEqual([]);
  });

  it("lets regenerate report missing thumbnails and remove other variants", async () => {
    const m = withMedia();
    const doc = await upload(m);
    await local({ dir: m.dir }).put(
      ".variants/a/x.png/f_webp&q_85&w_200",
      text("old"),
      "image/webp",
    );
    expect(await m.cms.media.regenerate(doc.id)).toEqual({
      rendered: 0,
      removed: 1,
      needsThumbnail: 1,
    });
    await m.cms.media.setThumbnail(doc.id, webp);
    expect(await m.cms.media.regenerate(doc.id)).toMatchObject({ removed: 0, needsThumbnail: 0 });
    expect(await m.cms.media.regenerate(doc.id, { force: true })).toMatchObject({
      needsThumbnail: 1,
    });
    expect(files(m.dir)).toContain(".variants/a/x.png/thumbnail");
    await m.client.signUp(admin);
    expect((await m.client.getSchema()).media).toEqual({ thumbnails: true });
  });

  it("is off with an image provider, which removes old thumbnails on regenerate", async () => {
    const { provider } = spy();
    const m = withMedia({ images: { provider: { ...provider, prerender: true } } });
    const doc = await upload(m);
    expect(doc).not.toHaveProperty("thumbnail");
    await local({ dir: m.dir }).put(".variants/a/x.png/thumbnail", webp, "image/webp");
    expect(await m.cms.media.regenerate(doc.id)).toMatchObject({ removed: 1 });
    await expect(m.cms.media.setThumbnail(doc.id, webp)).rejects.toThrow(/media.images/);
    await m.client.signUp(admin);
    expect((await m.client.getSchema()).media).toMatchObject({ thumbnails: false });
    expect(await status(m.client.media.setThumbnail(doc.id, blob(webp)))).toBe(404);
  });
});

describe("URLs for a site on another origin", () => {
  const cmsOrigin = "https://cms.example.com";
  const siteOrigin = "https://www.example.com";
  const withIpx = { images: { provider: ipx(), sizes: [100, 200] } };
  const collections = {
    posts: {
      fields: {
        hero: { type: "image" },
        body: { type: "richtext", allowed: ["image"] },
        download: { type: "link" },
      },
    },
  };

  // Every URL of a media document, an image field, a rich text image and a link to a file, `srcset` entries included.
  async function readUrls(options: object, media: Partial<MediaOptions> = {}) {
    const { cms } = withMedia(media, { ...options, collections });
    const image = await cms.media.upload(png300, { filename: "a.png", mimeType: "image/png" });
    const pdf = await cms.media.upload(text("%PDF"), {
      filename: "a.pdf",
      mimeType: "application/pdf",
    });
    const body = {
      type: "doc",
      content: [{ type: "image", attrs: { reference: { collection: "media", id: image.id } } }],
    };
    const download = { reference: { collection: "media", id: pdf.id } };
    const post = await cms.create("posts", { hero: image.id, body, download } as never);
    const read = (await cms.findById("posts", post.id, { richtext: "json" })) as any;

    const urlsOf = (doc: any) => [
      ...[doc.url, doc.src, doc.thumbnail].filter(Boolean),
      ...(doc.srcset ? doc.srcset.split(", ").map((entry: string) => entry.split(" ")[0]) : []),
    ];
    return [
      ...urlsOf(image),
      ...(await cms.find("media")).flatMap(urlsOf),
      ...urlsOf(read.hero),
      ...urlsOf(read.body.content[0].attrs),
      read.download.href,
    ] as string[];
  }

  it.each([
    ["an image provider", withIpx, "/_tenon/media/img/"],
    ["admin thumbnails", {}, "/_tenon/media/thumbnail/"],
  ])("are absolute on the CMS origin with %s", async (_, media, variant) => {
    const auth = { ...fastAuth, baseURL: `${cmsOrigin}/` };
    const urls = await readUrls({ site: { url: siteOrigin }, auth }, media);
    for (const url of urls) expect(url).toMatch(/^https:\/\/cms\.example\.com\/_tenon\/media\//);
    expect(urls).toContainEqual(expect.stringContaining(`${cmsOrigin}${variant}`));
  });

  it.each([
    ["without site.url", { auth: { ...fastAuth, baseURL: cmsOrigin } }],
    ["with only site.url", { site: { url: siteOrigin } }],
    [
      "with site.url on the CMS origin",
      { site: { url: cmsOrigin }, auth: { ...fastAuth, baseURL: cmsOrigin } },
    ],
    [
      "with a dynamic base URL",
      {
        site: { url: siteOrigin },
        auth: { ...fastAuth, baseURL: { allowedHosts: ["cms.example.com"] } },
      },
    ],
  ])("stay relative %s", async (_, options) => {
    const urls = await readUrls(options, withIpx);
    for (const url of urls) expect(url).toMatch(/^\/_tenon\/media\//);
  });

  it("keeps URLs that are already absolute", async () => {
    const provider = {
      getImage: (src: { key: string }) => ({ url: `https://img.test/${src.key}` }),
    };
    const auth = { ...fastAuth, baseURL: cmsOrigin };
    const urls = await readUrls({ site: { url: siteOrigin }, auth }, { images: { provider } });
    expect(urls).toContain("https://img.test/a.png");
  });
});

describe("signed part URLs", () => {
  const json = { "content-type": "application/json" };

  /** An upload of the signed-in admin, and a signed URL for each of its parts. */
  async function signedUpload() {
    const env = withMedia();
    await env.client.signUp(admin);
    const res = await env.fetchWithSession("/media/uploads", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ filename: "dot.png", mimeType: "image/png", size: png.length }),
    });
    const plan = (await res.json()) as { id: string };
    const path = (n: number) => `${origin}/_tenon/media/uploads/${plan.id}/parts/${n}`;

    /** The URL of part `n`. `signed` overrides what the signature covers. */
    const url = async (n: number, signed: { id?: string; n?: number; exp?: number } = {}) => {
      const { id = plan.id, n: part = n, exp = Date.now() + 60_000 } = signed;
      return `${path(n)}?${await signPart(base.secret, id, part, exp)}`;
    };
    // No cookie, no content type and no Origin, like `curl -T`.
    const put = (to: string, body: typeof png = png) =>
      env.cms.fetch(new Request(to, { method: "PUT", body }));
    const complete = () =>
      env.fetchWithSession(`/media/uploads/${plan.id}/complete`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ parts: [] }),
      });
    return { ...env, path, url, put, complete };
  }

  it("takes a part without a credential, a content type or an Origin", async () => {
    const { cms, url, put, complete } = await signedUpload();
    expect((await put(await url(1))).status).toBe(200);
    expect((await complete()).status).toBe(201);
    expect(await cms.find("media")).toHaveLength(1);
  });

  it.each([
    ["another part", { n: 2 }],
    ["another upload", { id: "other" }],
    ["a time that has passed", { exp: Date.now() - 1 }],
  ])("answers 403 to a signature for %s", async (_name, signed) => {
    const { url, put } = await signedUpload();
    expect((await put(await url(1, signed))).status).toBe(403);
  });

  it("decides by the signature alone, also with a valid session", async () => {
    const { fetch, url, put } = await signedUpload();
    const changed = (await url(1)).replace(/sig=(.)/, (_all, c) => `sig=${c === "0" ? "1" : "0"}`);
    expect((await put(changed)).status).toBe(403);
    expect((await fetch(changed, { method: "PUT", body: png })).status).toBe(403);
    expect((await fetch(await url(1), { method: "PUT", body: png })).status).toBe(200);
  });

  it("answers 404 for an upload older than a day and for a finished one", async () => {
    const { url, put, complete } = await signedUpload();
    const part = await url(1, { exp: Date.now() + 3 * DAY });
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    vi.setSystemTime(Date.now() + DAY + 1000);
    expect((await put(part)).status).toBe(404);

    vi.useRealTimers();
    await put(await url(1));
    expect((await complete()).status).toBe(201);
    expect((await put(await url(1))).status).toBe(404);
  });

  it("answers 400 for a part of the wrong length", async () => {
    const { url, put } = await signedUpload();
    expect((await put(await url(1), png.slice(1))).status).toBe(400);
  });

  it("still refuses a part without a signature and without a session", async () => {
    const { cms, path, fetch } = await signedUpload();
    const part = {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body: png,
    };
    expect((await cms.fetch(new Request(path(1), part))).status).toBe(404);
    expect((await fetch(path(1), part)).status).toBe(200);
  });
});
