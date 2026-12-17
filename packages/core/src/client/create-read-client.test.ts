import { expect, it, vi } from "vitest";
import { createClient, createReadClient } from "./index.ts";

it("reads like the full client", async () => {
  const requests = async (create: typeof createReadClient) => {
    const fetch = vi.fn(async (_url: RequestInfo | URL) => Response.json([]));
    const client = create({ baseUrl: "http://x", fetch, apiKey: "key" });
    const options = { locale: "de", richtext: "json" } as never;
    await client.find("posts" as never, options);
    await client.findOne("posts" as never, options);
    await client.findById("posts" as never, "1", options);
    await client.count("posts" as never, options);
    await client.getGlobal("general" as never, options);
    await client.localization();
    return fetch.mock.calls;
  };

  const calls = await requests(createReadClient);
  expect(calls).toHaveLength(6);
  expect(calls).toEqual(await requests(createClient));
});
