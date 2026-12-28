import { describe, expect, it } from "vitest";
import { documentTitle, normalize } from "./fields";

describe("normalize", () => {
  it("leaves fields the user MAY NOT read out of the payload", () => {
    const fields = {
      title: { type: "text" },
      secret: { type: "text", access: { read: false } },
    } as const;
    expect(normalize(fields as never, { title: "A" }, true)).toEqual({ title: "A" });
  });
});

describe("documentTitle", () => {
  const posts = { titleField: "name", fields: { name: { type: "text" } } } as never;

  it("reads the collection's title field", () => {
    expect(documentTitle({ id: "p1", name: "Hello" }, posts)).toBe("Hello");
  });

  it.each([
    ["an empty title", { id: "p1", name: "" }],
    ["no document", undefined],
  ])("is empty for %s, so the caller chooses the fallback", (_, doc) => {
    expect(documentTitle(doc, posts)).toBe("");
  });
});
