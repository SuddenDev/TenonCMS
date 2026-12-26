import { describe, expect, it } from "vitest";
import { levelOf, levelRoute, levelWhere, parentIdOf } from "./nested";

const nested = { parent: "parent" };

describe("levelOf", () => {
  it("reads the parent from the route query", () => {
    expect(levelOf({ parent: "a" })).toBe("a");
    expect(levelOf({})).toBeUndefined();
  });

  it("treats an empty or repeated parent as the top level", () => {
    expect(levelOf({ parent: "" })).toBeUndefined();
    expect(levelOf({ parent: ["a", "b"] })).toBeUndefined();
  });
});

describe("levelWhere", () => {
  it("keeps the top level to documents without a parent", () => {
    expect(levelWhere(nested, undefined)).toEqual({ parent: null });
  });

  it("keeps a level to the nested documents of its parent", () => {
    expect(levelWhere(nested, "a")).toEqual({ parent: "a" });
  });

  it("adds nothing for a collection that is not nested", () => {
    expect(levelWhere(undefined, "a")).toEqual({});
  });
});

describe("levelRoute", () => {
  it("leads to the list of a level, without a query for the top level", () => {
    const path = "/content/collections/pages";
    expect(levelRoute("pages", "home")).toEqual({ path, query: { parent: "home" } });
    expect(levelRoute("pages", undefined)).toEqual({ path, query: {} });
  });
});

describe("parentIdOf", () => {
  it("reads an id or a populated document, and null for none", () => {
    expect(parentIdOf("a")).toBe("a");
    expect(parentIdOf({ id: "a", title: "A" })).toBe("a");
    expect(parentIdOf(null)).toBeNull();
    expect(parentIdOf("")).toBeNull();
  });

  it("tells a missing field apart from an empty one", () => {
    expect(parentIdOf(undefined)).toBeUndefined();
  });
});
