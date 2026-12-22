import { describe, expect, it } from "vitest";
import { levelOf, levelQuery, levelRoute, levelWhere, parentIdOf } from "./nested";

const nested = { parent: "parent" };

describe("levelOf", () => {
  it("reads the parent and the scope from the route query", () => {
    expect(levelOf({ parent: "a", levels: "all" })).toEqual({ parent: "a", all: true });
    expect(levelOf({})).toEqual({ parent: undefined, all: false });
  });

  it("treats an empty or repeated parent as the top level", () => {
    expect(levelOf({ parent: "" }).parent).toBeUndefined();
    expect(levelOf({ parent: ["a", "b"] }).parent).toBeUndefined();
    expect(levelOf({ levels: "some" }).all).toBe(false);
  });
});

describe("levelQuery", () => {
  it("leaves out the top level and the current-level scope", () => {
    expect(levelQuery({ parent: undefined, all: false })).toEqual({});
    expect(levelQuery({ parent: "a", all: true })).toEqual({ parent: "a", levels: "all" });
  });
});

describe("levelWhere", () => {
  it("keeps the top level to documents without a parent", () => {
    expect(levelWhere(nested, { all: false }, false)).toEqual({ parent: null });
  });

  it("keeps a level to the nested documents of its parent", () => {
    expect(levelWhere(nested, { parent: "a", all: false }, true)).toEqual({ parent: "a" });
  });

  it("covers every level only while a search or filter is on", () => {
    expect(levelWhere(nested, { parent: "a", all: true }, true)).toEqual({});
    expect(levelWhere(nested, { parent: "a", all: true }, false)).toEqual({ parent: "a" });
  });

  it("adds nothing for a collection that is not nested", () => {
    expect(levelWhere(undefined, { parent: "a", all: false }, false)).toEqual({});
  });
});

describe("levelRoute", () => {
  const list = "/content/collections/pages";

  it("closes the open document when the level changes", () => {
    expect(levelRoute("pages", { id: "home", query: {} }, { parent: "home", all: false })).toEqual({
      path: list,
      query: { parent: "home" },
    });
    expect(levelRoute("pages", { id: "a", query: { parent: "home" } }, { all: false })).toEqual({
      path: list,
      query: {},
    });
  });

  it("keeps the open document while the level stays, as when a search covers every level", () => {
    expect(
      levelRoute("pages", { id: "a", query: { parent: "home" } }, { parent: "home", all: true }),
    ).toEqual({ path: `${list}/a`, query: { parent: "home", levels: "all" } });
  });

  it("leads to the list alone when no document is open", () => {
    expect(levelRoute("pages", { query: {} }, { parent: "home", all: false })).toEqual({
      path: list,
      query: { parent: "home" },
    });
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
