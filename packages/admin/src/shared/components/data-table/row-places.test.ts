import { expect, it } from "vitest";
import { placeAt, placeBy } from "./row-places";

// Services holds Web (closed, with rows inside), Design and more that is not loaded. Contact follows.
const rows = [
  { key: "services", level: 0 },
  { key: "web", level: 1 },
  { key: "design", level: 1 },
  { level: 1 },
  { key: "contact", level: 0 },
  { key: "about", level: 0 },
];
const options = { tree: true, holds: (key: string) => key === "web" };
const at = (key: string, gap: number, level: number) => placeAt(rows, key, gap, level, options);

it("knows the place after the last loaded row, but not after the rest of a level", () => {
  expect(at("about", 3, 1)).toMatchObject({ parent: "services", after: "design", known: true });
  expect(at("about", 4, 1)).toEqual({ parent: "services", level: 1, known: false });
  expect(at("about", 4, 0)).toMatchObject({ after: "services", before: "contact", known: true });
});

it("knows only the parent of a closed row with rows inside", () => {
  expect(at("about", 2, 2)).toEqual({ parent: "web", level: 2, known: false });
  expect(at("about", 5, 1)).toMatchObject({ parent: "contact", known: true });
});

it("gives no place where the row sits already", () => {
  expect(at("web", 1, 1)).toBeUndefined();
  expect(at("design", 3, 1)).toBeUndefined();
  expect(at("services", 0, 3)).toBeUndefined();
});

it("keeps a flat list flat", () => {
  const flat = ["a", "b", "c"].map((key) => ({ key, level: 0 }));
  const place = placeAt(flat, "a", 1, 5, { tree: false, holds: () => false });
  expect(place).toMatchObject({ after: "b", before: "c", level: 0 });
});

it("steps over the rows inside a neighbour", () => {
  expect(placeBy(rows, "contact", "up")).toMatchObject({ before: "services" });
  expect(placeBy(rows, "services", "down")).toMatchObject({ after: "contact", before: "about" });
  expect(placeBy(rows, "web", "out")).toMatchObject({ after: "services", before: "contact" });
  expect(placeBy(rows, "design", "down")).toBeUndefined();
  expect(placeBy(rows, "about", "down")).toBeUndefined();
});
