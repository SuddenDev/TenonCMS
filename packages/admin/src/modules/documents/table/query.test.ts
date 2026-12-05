import { expect, it } from "vitest";
import { availableColumns } from "./columns";
import { buildQuery, buildWhere, DEFAULT_SORT, defaultSort } from "./query";
import type { TableFilter } from "./filters";

const columns = availableColumns({
  fields: {
    name: { type: "text" },
    day: { type: "date" },
    size: { type: "number" },
    paid: { type: "boolean" },
    kind: { type: "select", options: ["a", "b"] },
  },
});
const where = (filters: TableFilter[], q = "") =>
  buildWhere({ filters, q }, columns, "name", "Europe/Berlin");

it("maps each kind of filter to a where condition", () => {
  expect(
    where([
      { key: "size", op: "gte", value: ["3"] },
      { key: "paid", op: "eq", value: ["false"] },
      { key: "kind", op: "in", value: ["a", "b"] },
      { key: "name", op: "contains", value: ["an"] },
    ]),
  ).toEqual({
    size: { gte: 3 },
    paid: { eq: false },
    kind: { in: ["a", "b"] },
    name: { contains: "an" },
  });
});

it("compares a date field by its day", () => {
  expect(where([{ key: "day", op: "after", value: ["2026-12-01"] }])).toEqual({
    day: { gt: "2026-12-01" },
  });
  expect(where([{ key: "day", op: "on", value: ["2026-12-01"] }])).toEqual({
    day: { eq: "2026-12-01" },
  });
});

it("turns a day into a range of instants in the time zone for a time", () => {
  expect(where([{ key: "updatedAt", op: "on", value: ["2026-12-01"] }]).updatedAt).toEqual({
    gte: "2026-11-30T23:00:00.000Z",
    lt: "2026-12-01T23:00:00.000Z",
  });
  expect(where([{ key: "updatedAt", op: "after", value: ["2026-12-01"] }]).updatedAt).toEqual({
    gte: "2026-12-01T23:00:00.000Z",
  });
  expect(where([{ key: "createdAt", op: "before", value: ["2026-12-01"] }]).createdAt).toEqual({
    lt: "2026-11-30T23:00:00.000Z",
  });
});

it("excludes the checked choices", () => {
  expect(where([{ key: "kind", op: "notIn", value: ["a"] }])).toEqual({ kind: { notIn: ["a"] } });
});

it("filters the status by publishedAt and hasDraft", () => {
  expect(where([{ key: "status", op: "eq", value: ["published"] }])).toEqual({
    publishedAt: { ne: null },
  });
  expect(where([{ key: "status", op: "eq", value: ["draft"] }])).toEqual({ publishedAt: null });
  expect(where([{ key: "status", op: "eq", value: ["changed"] }])).toEqual({
    publishedAt: { ne: null },
    hasDraft: { eq: true },
  });
  expect(where([{ key: "status", op: "eq", value: ["nope"] }])).toEqual({});
});

it("searches the title and keeps a filter on it", () => {
  expect(where([{ key: "name", op: "contains", value: ["an"] }], " ana ")).toEqual({
    name: { contains: "ana" },
  });
});

it("skips a filter without a usable value", () => {
  expect(where([{ key: "size", op: "gt", value: ["x"] }])).toEqual({});
  expect(where([{ key: "day", op: "on", value: ["tomorrow"] }])).toEqual({});
});

it("builds the page window and the default order", () => {
  const query = buildQuery({ q: "", page: 3, filters: [] }, columns, "name", "UTC");

  expect(query).toMatchObject({ sort: DEFAULT_SORT, limit: 50, offset: 100 });
});

it("sorts the status by publishedAt", () => {
  expect(
    buildQuery({ q: "", page: 1, filters: [], sort: "-status" }, columns, "name", "UTC").sort,
  ).toBe("-publishedAt");
});

it("uses the custom order of an orderable collection that has one until the editor picks one", () => {
  expect(defaultSort({ orderable: true }, true)).toBe("custom");
  expect(defaultSort({ orderable: true }, false)).toBe(DEFAULT_SORT);
  expect(defaultSort({}, true)).toBe(DEFAULT_SORT);
  const state = { q: "", page: 1, filters: [] };
  expect(buildQuery(state, columns, "name", "UTC", 50, "custom").sort).toBe("custom");
  expect(buildQuery({ ...state, sort: "-size" }, columns, "name", "UTC", 50, "custom").sort).toBe(
    "-size",
  );
});
