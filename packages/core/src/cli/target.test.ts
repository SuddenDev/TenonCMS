import { afterEach, describe, expect, it, vi } from "vitest";
import { remoteClient } from "./target.ts";

afterEach(() => vi.unstubAllGlobals());

describe("remoteClient", () => {
  it("sends the key and the instance's Origin to the instance only", async () => {
    const sent: Request[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(new Request(input, init));
      return new Response(null, { status: 204 });
    });
    const { fetchFn } = await remoteClient("https://cms.test/admin", "key-1");

    await fetchFn("https://cms.test/_tenon/import/uploads/u1", { method: "DELETE" });
    await fetchFn("https://bucket.s3.test/a.zip?sig=1", { method: "PUT" });

    expect(sent[0]!.headers.get("origin")).toBe("https://cms.test");
    expect(sent[0]!.headers.get("x-api-key")).toBe("key-1");
    expect(sent[1]!.headers.has("origin")).toBe(false);
    expect(sent[1]!.headers.has("x-api-key")).toBe(false);
  });
});
