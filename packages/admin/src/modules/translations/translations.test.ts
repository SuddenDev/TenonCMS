import { expect, it } from "vitest";
import type { Fields } from "@/shared/api";
import { firstPath, matchesQuery, textOf, textsWhere, translationGroups } from "./translations";

const defaults = {
  general: { search: { en: "Search", de: "Suche" }, close: { en: "Close" } },
};

it("counts a text without a saved text and without a code default as missing", () => {
  expect(textOf(defaults, {}, "de", "general", "close")).toMatchObject({
    value: "",
    missing: true,
  });
  expect(textOf(defaults, {}, "de", "general", "search")).toMatchObject({
    value: "Suche",
    missing: false,
    changed: false,
  });
});

it("tells a saved text equal to English from a missing one", () => {
  const de = { general: { close: "Close", search: null } };
  expect(textOf(defaults, de, "de", "general", "close")).toMatchObject({
    missing: false,
    changed: true,
  });
});

it("counts a text equal to its code default as not changed", () => {
  const de = { general: { search: "Suche" } };
  expect(textOf(defaults, de, "de", "general", "search").changed).toBe(false);
});

it("counts a cleared field without a code default as missing", () => {
  expect(textOf(defaults, { general: { close: "" } }, "de", "general", "close").missing).toBe(true);
});

it("lists the missing and the changed texts of a language", () => {
  const de = { general: { search: "Finden" } };
  expect(textsWhere("missing", defaults, de, "de")).toEqual(new Set(["general.close"]));
  expect(textsWhere("changed", defaults, de, "de")).toEqual(new Set(["general.search"]));
});

it("matches every word of a search in any part", () => {
  expect(matchesQuery("send but", ["Send button", "comments"])).toBe(true);
  expect(matchesQuery("send email", ["Send button"])).toBe(false);
  expect(matchesQuery("", ["anything"])).toBe(true);
});

it("opens the first language that is not the default one, else Content structure", () => {
  expect(firstPath(true, true, ["en", "de"], "en")).toBe("/content/translations/de");
  expect(firstPath(false, true, ["en", "de"], "en")).toBe("/content/translations/structure");
  expect(firstPath(false, false, ["en", "de"], "en")).toBeUndefined();
});

const fields = {
  general: {
    type: "group",
    label: "General",
    fields: { search: { type: "text", label: "Search field" }, close: { type: "text" } },
  },
  footer: { type: "group", fields: { imprint: { type: "text" } } },
} as unknown as Fields;
const groupsOf = (options: { pinned?: Set<string>; query?: string; locale?: string }) =>
  translationGroups({
    fields,
    defaults,
    values: { en: { general: { close: "Shut" } }, de: {} },
    locale: "de",
    defaultLocale: "en",
    query: "",
    ...options,
  });

it("shows the text of the default language to translate, and the code default in the default language", () => {
  const [general] = groupsOf({});
  expect(general).toMatchObject({ group: "general", label: "General", missing: 1 });
  expect(general!.rows).toMatchObject([
    { id: "general.search", label: "Search field", from: "Search", value: "Suche" },
    { id: "general.close", label: "close", from: "Shut", missing: true },
  ]);

  const close = groupsOf({ locale: "en" })[0]!.rows[1];
  expect(close).toMatchObject({ from: "Close", value: "Shut", changed: true });
});

it("leaves out the rows that are not pinned or do not match the search, and a group without rows", () => {
  expect(groupsOf({}).map((g) => g.group)).toEqual(["general", "footer"]);

  const pinned = groupsOf({ pinned: new Set(["general.close"]) });
  expect(pinned.map((g) => g.rows.map((r) => r.id))).toEqual([["general.close"]]);

  expect(groupsOf({ query: " search field " }).map((g) => g.rows.map((r) => r.id))).toEqual([
    ["general.search"],
  ]);
  expect(groupsOf({ query: "nothing" })).toEqual([]);
});
