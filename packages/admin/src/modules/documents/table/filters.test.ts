import { expect, it } from "vitest";
import { putFilter, type TableFilter } from "./filters";

it("puts a filter in place of the one it edits and of one with the same comparison", () => {
  const size: TableFilter = { key: "size", op: "gt", value: ["1"] };
  const name: TableFilter = { key: "name", op: "contains", value: ["a"] };
  const day: TableFilter = { key: "day", op: "on", value: ["2026-12-01"] };

  expect(putFilter([size, name], { key: "size", op: "gt", value: ["2"] })).toEqual([
    name,
    { key: "size", op: "gt", value: ["2"] },
  ]);
  expect(putFilter([size, name, day], { key: "size", op: "lt", value: ["9"] }, size)).toEqual([
    { key: "size", op: "lt", value: ["9"] },
    name,
    day,
  ]);
  expect(putFilter([size, name], { key: "name", op: "contains", value: ["b"] }, size)).toEqual([
    { key: "name", op: "contains", value: ["b"] },
  ]);
});
