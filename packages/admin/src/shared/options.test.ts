import { expect, it } from "vitest";
import { globalPath } from "./options";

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
