import { describe, expect, it, vi } from "vitest";
import { type CmsOptions, defineCms, type Storage } from "../../index.ts";
import { durableObject } from "./index.ts";
import { withMediaCache } from "./media-cache.ts";

const PUBLIC = "public, max-age=86400, s-maxage=3600";
const options = {
  database: durableObject(),
  secret: "workerd-test-secret-workerd-test-secret",
};
const cmsWith = (media?: Pick<NonNullable<CmsOptions<{}, {}>["media"] & object>, "access">) =>
  defineCms({ ...options, media: media && { storage: {} as Storage, ...media } });

/** A CMS object that counts its requests and answers each with a new body. */
function object(headers: Record<string, string>, status = 200) {
  const stub = {
    requests: 0,
    fetch: async () => {
      const body = `file ${++stub.requests}`;
      return new Response(body, {
        status,
        headers: { "content-length": String(body.length), etag: '"v1"', ...headers },
      });
    },
  };
  return stub;
}

let files = 0;
/** A URL that no other test stored. */
const fileUrl = (kind = "files") =>
  `https://cms.example.com/_tenon/media/${kind}/${++files}-${Date.now()}.png`;

/** Asks twice, with the first answer stored in between. */
async function twice(
  stub: ReturnType<typeof object>,
  url: string,
  init?: RequestInit,
  cms: object = cmsWith(),
) {
  const cached = withMediaCache(stub, cms);
  const first = await (await cached.fetch(new Request(url, init))).text();
  await new Promise((resolve) => setTimeout(resolve, 50));
  const second = await cached.fetch(new Request(url, init));
  return { first, second: await second.text(), response: second };
}

describe("withMediaCache", () => {
  it.each(["files", "img", "thumbnail"])("keeps a public file of /media/%s", async (kind) => {
    const stub = object({ "cache-control": PUBLIC });

    const { second, response } = await twice(stub, fileUrl(kind));

    expect(second).toBe("file 1");
    expect(response.headers.get("etag")).toBe('"v1"');
    expect(stub.requests).toBe(1);
  });

  it("answers a range and a matching `If-None-Match` from the kept file", async () => {
    const stub = object({ "cache-control": PUBLIC });
    const url = fileUrl();
    await twice(stub, url);
    const cached = withMediaCache(stub, cmsWith());

    const part = await cached.fetch(new Request(url, { headers: { range: "bytes=0-3" } }));
    expect(part.status).toBe(206);
    expect(await part.text()).toBe("file");

    const same = await cached.fetch(new Request(url, { headers: { "if-none-match": '"v1"' } }));
    expect(same.status).toBe(304);
    expect(stub.requests).toBe(1);
  });

  it.each([
    ["a private answer", object({ "cache-control": "private, no-cache" })],
    ["an answer without `Cache-Control`", object({})],
    ["an error", object({ "cache-control": PUBLIC }, 404)],
    ["a file too large to copy", object({ "cache-control": PUBLIC, "content-length": "99999999" })],
  ])("never keeps %s", async (_, stub) => {
    await twice(stub, fileUrl());
    expect(stub.requests).toBe(2);
  });

  it("sends every other request to the object", async () => {
    const stub = object({ "cache-control": PUBLIC });

    await twice(stub, "https://cms.example.com/_tenon/collections/posts");
    await twice(stub, fileUrl(), { method: "POST" });
    await twice(stub, fileUrl(), { headers: { cookie: "better-auth.session_token=x" } });

    expect(stub.requests).toBe(6);
  });

  it("stays off with a media `read` rule, also for a file kept before", async () => {
    const stub = object({ "cache-control": PUBLIC });
    const url = fileUrl();
    await twice(stub, url);

    await twice(stub, url, undefined, cmsWith({ access: { read: () => false } }));

    expect(stub.requests).toBe(3);
  });

  it("answers when the cache fails", async () => {
    const put = vi.spyOn(caches.default, "put").mockRejectedValue(new Error("full"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    const { first } = await twice(object({ "cache-control": PUBLIC }), fileUrl());

    expect(first).toBe("file 1");
    put.mockRestore();
    errors.mockRestore();
  });
});
