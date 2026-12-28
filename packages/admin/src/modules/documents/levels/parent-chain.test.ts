import { afterEach, expect, it, vi } from "vitest";
import { client, CmsError } from "@/shared/api";
import { parentChain } from "./parent-chain";

afterEach(() => void vi.restoreAllMocks());

// The parent of each page.
function pages(parents: Record<string, string | null>) {
  return vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => {
    if (!(id in parents)) throw new CmsError(404, { message: "Not found" });
    return { id, parent: parents[id] };
  }) as never);
}

async function idsOf(start: string, max = 20) {
  const ids: string[] = [];
  for await (const doc of parentChain("pages", "parent", start, {}, max)) ids.push(doc.id);
  return ids;
}

it("walks from a document up to the top level, in the language of the reads", async () => {
  const findById = pages({ a: null, b: "a", c: "b" });
  const read = { locale: "de", fallback: true };

  const ids: string[] = [];
  for await (const doc of parentChain("pages", "parent", "c", read, 20)) ids.push(doc.id);

  expect(ids).toEqual(["c", "b", "a"]);
  expect(findById).toHaveBeenCalledWith("pages", "c", { populate: false, ...read });
});

it("ends after `max` documents", async () => {
  pages({ a: null, b: "a", c: "b" });
  expect(await idsOf("c", 2)).toEqual(["c", "b"]);
});

it("ends at a document it read before, so a stored cycle does not repeat", async () => {
  pages({ a: "b", b: "a" });
  expect(await idsOf("a")).toEqual(["a", "b"]);
});

it("throws for a parent that cannot be read, after the documents below it", async () => {
  pages({ b: "gone" });
  const ids: string[] = [];

  await expect(
    (async () => {
      for await (const doc of parentChain("pages", "parent", "b", {}, 20)) ids.push(doc.id);
    })(),
  ).rejects.toThrow("Not found");
  expect(ids).toEqual(["b"]);
});
