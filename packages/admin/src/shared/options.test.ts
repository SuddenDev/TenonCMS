import { expect, it } from "vitest";
import { collectionPath, documentPath, globalPath } from "./options";

it("puts a global with `nav.display: settings` under the Settings page", () => {
  expect(globalPath("seo", { nav: { display: "settings" } })).toBe("/content/settings/globals/seo");
});

it.each([
  ["another display", { nav: { display: "main" } }],
  ["no `nav`", {}],
  ["no entry in the schema", undefined],
])("puts a global with %s under the content pages", (_, global) => {
  expect(globalPath("footer", global)).toBe("/content/globals/footer");
});

it("encodes a name with URL characters", () => {
  expect(globalPath("a/b?c")).toBe("/content/globals/a%2Fb%3Fc");
});

it("builds the path of a collection's list and of its documents", () => {
  expect(collectionPath("posts")).toBe("/content/collections/posts");
  expect(documentPath("posts", "p1")).toBe("/content/collections/posts/p1");
  expect(documentPath("posts", "new")).toBe("/content/collections/posts/new");
  expect(documentPath("a/b", "c?d")).toBe("/content/collections/a%2Fb/c%3Fd");
});
