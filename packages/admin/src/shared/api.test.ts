import { afterEach, expect, it, vi } from "vitest";

afterEach(() => void vi.unstubAllGlobals());

it("reads rich text as JSON, unless a read asks for HTML", async () => {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    urls.push(String(input instanceof Request ? input.url : input));
    return Response.json([]);
  });

  // The client takes the global `fetch` when the module loads.
  vi.resetModules();
  const { client } = await import("@/shared/api");

  await client.find("posts");
  await client.findOne("posts", {});
  await client.findById("posts", "1");
  await client.getGlobal("footer");
  for (const url of urls) expect(url).toContain("richtext=json");

  await client.findById("posts", "1", { richtext: "html" });
  expect(urls.at(-1)).toContain("richtext=html");
});
