import { expect, it } from "vitest";
import { availableColumns } from "./columns";
import { readState, writeState } from "./url-state";

const columns = availableColumns({
  fields: {
    name: { type: "text" },
    day: { type: "date" },
    size: { type: "number" },
    tags: { type: "select", options: ["a", "b"], many: true },
    body: { type: "richtext" },
  },
});

it("reads sort, search, page and filters from the query", () => {
  const state = readState(
    { sort: "-name", q: "ana", page: "3", f: ["day:after:2026-12-01", "size:gt:5"] },
    columns,
  );

  expect(state).toEqual({
    sort: "-name",
    q: "ana",
    page: 3,
    filters: [
      { key: "day", op: "after", value: ["2026-12-01"] },
      { key: "size", op: "gt", value: ["5"] },
    ],
  });
});

it("reads a single filter and a list of values", () => {
  const state = readState({ f: "updatedAt:on:2026-12-01" }, columns);
  expect(state.filters).toEqual([{ key: "updatedAt", op: "on", value: ["2026-12-01"] }]);
});

it("falls back to defaults for an empty query", () => {
  expect(readState({}, columns)).toEqual({ sort: undefined, q: "", page: 1, filters: [] });
});

it("drops what the table cannot sort or filter by", () => {
  const state = readState(
    {
      sort: "-body",
      page: "-4",
      f: ["body:contains:x", "tags:in:a", "name:gt:1", "nope:eq:1", "broken", "name:contains:"],
    },
    columns,
  );

  expect(state.sort).toBeUndefined();
  expect(state.page).toBe(1);
  expect(state.filters).toEqual([]);
});

it("round-trips values that hold separators", () => {
  const state = {
    sort: "name",
    q: "a & b",
    page: 2,
    filters: [{ key: "name", op: "contains" as const, value: ["x:y,z"] }],
  };

  const query = writeState({}, state);

  expect(readState(query as never, columns)).toEqual(state);
});

it("keeps other query keys and leaves no key for defaults", () => {
  const query = writeState(
    { ref: "pages:1", sort: "name", page: "2", f: ["size:eq:1"] },
    { sort: undefined, q: "", page: 1, filters: [] },
  );

  expect(query).toEqual({ ref: "pages:1" });
});

it("keeps the custom order only for an orderable collection", () => {
  expect(readState({ sort: "custom" }, columns).sort).toBeUndefined();
  expect(readState({ sort: "-custom" }, columns, true).sort).toBe("-custom");
});
