import { expect, it } from "vitest";
import { nextSort, pageItems } from "./data-table";

it("lists every page of a short table", () => {
  expect(pageItems(1, 1)).toEqual([1]);
  expect(pageItems(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

it("keeps the first and last page and the neighbors of a long table", () => {
  expect(pageItems(1, 20)).toEqual([1, 2, "…", 20]);
  expect(pageItems(10, 20)).toEqual([1, "…", 9, 10, 11, "…", 20]);
  expect(pageItems(20, 20)).toEqual([1, "…", 19, 20]);
  expect(pageItems(3, 20)).toEqual([1, 2, 3, 4, "…", 20]);
});

it("cycles ascending, descending, default", () => {
  const fallback = "-updatedAt";
  expect(nextSort(fallback, "title", fallback)).toBe("title");
  expect(nextSort("title", "title", fallback)).toBe("-title");
  expect(nextSort("-title", "title", fallback)).toBeUndefined();
});

it("skips the step that equals the default for the default column", () => {
  const fallback = "-updatedAt";
  expect(nextSort(fallback, "updatedAt", fallback)).toBe("updatedAt");
  expect(nextSort("updatedAt", "updatedAt", fallback)).toBeUndefined();
});
