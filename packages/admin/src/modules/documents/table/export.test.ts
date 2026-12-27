// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";
import { client, schema } from "@/shared/api";
import { availableColumns } from "./columns";
import { csvRows, exportCsv } from "./export";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/modules/documents/table/csv", async (original) => ({
  ...(await original<typeof import("@/modules/documents/table/csv")>()),
  downloadCsv: download,
}));

const fields = {
  name: { type: "text" as const },
  kind: { type: "select" as const, options: [{ value: "a", label: "Alpha" }, "b"] },
  owner: { type: "relation" as const, collection: "people" },
};
const columns = availableColumns({ fields, drafts: false }).slice(0, 3);
const labels = { published: "Published", draft: "Draft" };

beforeEach(() => {
  vi.restoreAllMocks();
  download.mockReset();
  schema.value = {
    collections: { people: { fields: { full: { type: "text" } }, titleField: "full" } },
  } as never;
});

it("writes labels and related titles instead of stored values", () => {
  const rows = csvRows(
    columns,
    ["Name", "Kind", "Owner"],
    [
      { name: "Ana", kind: "a", owner: { id: "p1", full: "Max Muster" } },
      { name: "Bo", kind: "b" },
    ],
    labels,
  );

  expect(rows).toEqual([
    ["Name", "Kind", "Owner"],
    ["Ana", "Alpha", "Max Muster"],
    ["Bo", "b", null],
  ]);
});

it("writes stored values for raw values: ids, lists as JSON and the status keyword", () => {
  const tags = { type: "select" as const, many: true, options: ["x", "y"] };
  const all = availableColumns({ fields: { ...fields, tags } });
  const doc = { name: "Ana", kind: "a", owner: "p1", tags: ["x", "y"], publishedAt: "2026-01-01" };

  const [, row] = csvRows(all, [], [doc], labels, true);

  expect(row).toEqual(["Ana", "a", "p1", '["x","y"]', null, null, "published"]);
});

it("reads every page, reports the progress and downloads one file", async () => {
  const pages = [Array.from({ length: 200 }, (_, i) => ({ name: `n${i}` })), [{ name: "last" }]];
  const find = vi.spyOn(client, "find").mockImplementation((async () => pages.shift()) as never);
  vi.spyOn(client, "count").mockResolvedValue(201 as never);
  const progress = vi.fn();

  await exportCsv({
    name: "orders",
    collection: {},
    columns: columns.slice(0, 2),
    headers: ["Name", "Kind"],
    labels,
    query: { where: { name: { contains: "n" } }, sort: "name" },
    separator: ";",
    onProgress: progress,
  });

  expect(progress.mock.calls).toEqual([
    [0, 201],
    [200, 201],
    [201, 201],
  ]);
  expect(find).toHaveBeenCalledTimes(2);
  expect(find.mock.calls[1]![1]).toMatchObject({ offset: 200, sort: "name" });
  const [filename, csv] = download.mock.calls[0]!;
  expect(filename).toMatch(/^orders-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(csv.split("\r\n")).toHaveLength(203);
  expect(csv.split("\r\n")[0]).toBe("\uFEFFName;Kind");
});
