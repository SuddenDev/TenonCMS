import { expect, it } from "vitest";
import { availableColumns, defaultColumns, visibleColumns } from "./columns";

const collection = {
  fields: {
    name: { type: "text" as const },
    secret: { type: "text" as const, access: { read: false } },
    body: { type: "richtext" as const },
    owner: { type: "relation" as const, collection: "users" },
    tags: { type: "select" as const, options: ["a"], many: true },
  },
};

it("lists readable fields that fit a cell, then the times and the status", () => {
  const keys = availableColumns(collection).map((c) => c.key);

  expect(keys).toEqual(["name", "owner", "tags", "createdAt", "updatedAt", "status"]);
});

it("offers no status without drafts", () => {
  const keys = availableColumns({ ...collection, drafts: false }).map((c) => c.key);

  expect(keys).not.toContain("status");
});

it("sorts and filters only by columns that hold one value", () => {
  const byKey = Object.fromEntries(availableColumns(collection).map((c) => [c.key, c]));

  expect(byKey.name).toMatchObject({ sortable: true, filterable: true });
  expect(byKey.owner).toMatchObject({ sortable: false, filterable: true });
  expect(byKey.tags).toMatchObject({ sortable: false, filterable: false });
  expect(byKey.updatedAt).toMatchObject({ sortable: true, filterable: true });
});

it("starts from the collection's columns and adds the status", () => {
  const available = availableColumns(collection);

  expect(defaultColumns({ columns: ["name", "updatedAt"] }, available)).toEqual([
    "name",
    "updatedAt",
    "status",
  ]);
  expect(defaultColumns({ columns: ["name", "gone"], drafts: false }, available)).toEqual(["name"]);
});

it("shows the stored columns in the stored order and ignores unknown ones", () => {
  const available = availableColumns(collection);
  const shown = visibleColumns(["updatedAt", "gone", "name", "name"], available, ["name"]);

  expect(shown.map((c) => c.key)).toEqual(["updatedAt", "name"]);
});

it("falls back to the defaults for nothing usable stored", () => {
  const available = availableColumns(collection);

  expect(visibleColumns(null, available, ["owner"]).map((c) => c.key)).toEqual(["owner"]);
  expect(visibleColumns(["gone"], available, ["owner"]).map((c) => c.key)).toEqual(["owner"]);
  expect(visibleColumns("x", available, []).map((c) => c.key)).toEqual(["name"]);
});
