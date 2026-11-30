import { describe, expect, it } from "vitest";
import { traceFetch } from "./verbose.ts";

const traced = (answer: () => Promise<Response>) => {
  const lines: string[] = [];
  const fetch = traceFetch(answer, (line) => lines.push(line));
  return { lines, fetch };
};

describe("traceFetch", () => {
  it("logs method, URL without query and status, but no header", async () => {
    const { lines, fetch } = traced(async () => Response.json({ ok: true }));

    await fetch("https://cms.test/_tenon/export?X-Amz-Signature=secret", {
      method: "POST",
      headers: { authorization: "Bearer token-1", "x-api-key": "key-1" },
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^POST https:\/\/cms\.test\/_tenon\/export → 200 \(\d+ ms\)$/);
    expect(lines.join()).not.toMatch(/secret|token-1|key-1/);
  });

  it("adds the body of a failed answer, and leaves it readable for the caller", async () => {
    const { lines, fetch } = traced(async () =>
      Response.json({ message: "Forbidden" }, { status: 403 }),
    );

    const res = await fetch(new Request("https://cms.test/_tenon/import/uploads/1/parts/1"), {
      method: "PUT",
    });

    expect(lines[0]).toContain("PUT https://cms.test/_tenon/import/uploads/1/parts/1 → 403");
    expect(lines[0]).toContain('{"message":"Forbidden"}');
    expect(await res.json()).toEqual({ message: "Forbidden" });
  });

  it("logs a network error and throws it again", async () => {
    const { lines, fetch } = traced(() => Promise.reject(new TypeError("fetch failed")));

    await expect(fetch("https://cms.test/_tenon/schema")).rejects.toThrow("fetch failed");
    expect(lines).toEqual(["GET https://cms.test/_tenon/schema → fetch failed"]);
  });
});
