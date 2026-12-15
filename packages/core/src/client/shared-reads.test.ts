import { describe, expect, it } from "vitest";
import { createClient, createRequestClient } from "./index.ts";

// Answers each read with the number of requests so far, after a tick. `fail` names the requests that answer a 500.
const recording = ({ fail = [] as number[] } = {}) => {
  const sent: string[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    sent.push(`${request.method} ${new URL(request.url).pathname}`);
    const n = sent.length;
    await Promise.resolve();
    return Response.json({ n, tags: [] }, { status: fail.includes(n) ? 500 : 200 });
  };
  return { sent, fetch };
};

const baseUrl = "https://cms.example.com";
const visitor = { headers: new Headers() };

describe("sharedReads", () => {
  it("sends equal reads of one request client once, at the same time and later", async () => {
    const { sent, fetch } = recording();
    const client = createRequestClient(visitor, { baseUrl, fetch });

    await Promise.all([client.getGlobal("site" as never), client.getGlobal("site" as never)]);
    await client.getGlobal("site" as never);

    expect(sent).toEqual(["GET /_tenon/globals/site"]);
  });

  it("sends reads with other options on their own", async () => {
    const { sent, fetch } = recording();
    const client = createRequestClient(visitor, { baseUrl, fetch });

    await client.find("posts" as never, { limit: 1 } as never);
    await client.find("posts" as never, { limit: 2 } as never);

    expect(sent).toHaveLength(2);
  });

  it("gives each caller a copy, so one that changes it does not change the other's", async () => {
    const { fetch } = recording();
    const client = createRequestClient(visitor, { baseUrl, fetch });
    const read = async () =>
      (await client.getGlobal("site" as never)) as unknown as { tags: string[] };

    (await read()).tags.push("changed");

    expect((await read()).tags).toEqual([]);
  });

  it("reads again after a write of the same client", async () => {
    const { sent, fetch } = recording();
    const client = createRequestClient(visitor, { baseUrl, fetch });

    await client.getGlobal("site" as never);
    await client.setGlobal("site" as never, {} as never);
    await client.getGlobal("site" as never);

    expect(sent).toEqual([
      "GET /_tenon/globals/site",
      "PUT /_tenon/globals/site",
      "GET /_tenon/globals/site",
    ]);
  });

  it("does not keep a read that started while a write ran", async () => {
    const { sent, fetch } = recording();
    const client = createRequestClient(visitor, { baseUrl, fetch });

    await Promise.all([
      client.setGlobal("site" as never, {} as never),
      client.getGlobal("site" as never),
    ]);
    await client.getGlobal("site" as never);

    expect(sent.filter((request) => request.startsWith("GET"))).toHaveLength(2);
  });

  it("reads again after a failed read", async () => {
    const { fetch } = recording({ fail: [1] });
    const client = createRequestClient(visitor, { baseUrl, fetch });

    await expect(client.getGlobal("site" as never)).rejects.toMatchObject({ status: 500 });

    expect(await client.getGlobal("site" as never)).toMatchObject({ n: 2 });
  });

  it("shares no read of state that changes on its own, such as jobs", async () => {
    const { sent, fetch } = recording();
    const client = createRequestClient(visitor, { baseUrl, fetch });

    await client.jobs.list();
    await client.jobs.list();

    expect(sent).toHaveLength(2);
  });

  it("shares nothing between two clients", async () => {
    const { sent, fetch } = recording();

    for (const cookie of ["session=1", "session=2"])
      await createRequestClient({ headers: new Headers({ cookie }) }, { baseUrl, fetch }).getGlobal(
        "site" as never,
      );

    expect(sent).toHaveLength(2);
  });

  it("is off for `createClient()` and with `shareReads: false`", async () => {
    for (const create of [
      (fetch: typeof globalThis.fetch) => createClient({ baseUrl, fetch }),
      (fetch: typeof globalThis.fetch) =>
        createRequestClient(visitor, { baseUrl, fetch, shareReads: false }),
    ]) {
      const { sent, fetch } = recording();
      const client = create(fetch);
      await client.getGlobal("site" as never);
      await client.getGlobal("site" as never);
      expect(sent).toHaveLength(2);
    }
  });
});
