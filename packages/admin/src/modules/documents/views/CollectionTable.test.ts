// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { client, schema } from "@/shared/api";
import { pendingConfirm } from "@/shared/composables/useAction";
import { linkedDeletion } from "@/shared/linked-deletion";
import { i18n } from "@/shared/i18n";
import { providePanes } from "@/shared";
import CollectionTable from "./CollectionTable.vue";

let app: App | undefined;
let router: Router;

const docs = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => ({
    id: `d${from + i}`,
    name: `Order ${from + i}`,
    size: from + i,
    updatedAt: "2026-12-01T10:00:00.000Z",
    publishedAt: null,
  }));

const download = vi.hoisted(() => vi.fn());
vi.mock("@/shared/csv", async (original) => ({
  ...(await original<typeof import("@/shared/csv")>()),
  downloadCsv: download,
}));

const find = vi.spyOn(client, "find");
const count = vi.spyOn(client, "count");
const bulk = vi.spyOn(client, "bulk");

beforeEach(async () => {
  localStorage.clear();
  find.mockReset().mockImplementation((async () => docs(3)) as never);
  count.mockReset().mockResolvedValue(3 as never);
  bulk.mockReset().mockImplementation((async (_name: string, _action: string, ids: string[]) => ({
    done: ids,
    failed: [],
  })) as never);
  schema.value = {
    collections: {
      orders: {
        view: "table",
        titleField: "name",
        columns: ["name", "size"],
        fields: { name: { type: "text" }, size: { type: "number" } },
      },
    },
  } as never;
});

afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

async function select(...ids: string[]) {
  for (const id of ids) {
    q(`select-${id}`).click();
    await nextTick();
  }
}

const confirmDelete = () =>
  [...document.querySelectorAll("button")]
    .find((b) => b.textContent?.trim() === "Delete" && b.closest("[role=alertdialog]"))!
    .click();

async function mount(path = "/c/orders") {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/c/:name", component: { render: () => null } },
      // The rows link to documents.
      { path: "/content/:rest(.*)*", component: { render: () => null } },
    ],
  });
  await router.push(path);
  const View = defineComponent({
    setup() {
      const row = ref<HTMLElement>();
      providePanes(row);
      return () => h("div", { ref: row }, h(CollectionTable, { name: "orders" }));
    },
  });
  app = createApp(View).use(i18n).use(router).use(createHead());
  app.mount(document.body.appendChild(document.createElement("div")));
  await settle();
}

const settle = () => new Promise((r) => setTimeout(r, 50));
const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;
const rowNames = () =>
  [...document.querySelectorAll("tbody tr")].map((r) =>
    r.querySelector("td:nth-child(2)")?.textContent?.trim(),
  );
const lastFind = () => find.mock.calls.at(-1)![1] as Record<string, unknown>;

it("reads the first page, newest edit first, and shows its range", async () => {
  await mount();

  expect(lastFind()).toMatchObject({ sort: "-updatedAt", limit: 50, offset: 0, where: {} });
  expect(rowNames()).toEqual(["Order 0", "Order 1", "Order 2"]);
  expect(q("range").textContent).toBe("1–3 of 3");
});

it("shows the columns of the collection, with the status", async () => {
  await mount();

  const heads = [...document.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
  expect(heads).toEqual(["", "Name", "Size", "Status", "Row actions"]);
});

it("shows the columns the browser stored", async () => {
  localStorage.setItem("tenon-table-columns:orders", JSON.stringify(["size", "name"]));
  await mount();

  const heads = [...document.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
  expect(heads).toEqual(["", "Size", "Name", "Row actions"]);
});

it("sorts by a header and keeps the sort in the URL", async () => {
  await mount();

  q("sort-name").click();
  await settle();

  expect(lastFind()).toMatchObject({ sort: "name" });
  expect(router.currentRoute.value.query.sort).toBe("name");
});

it("reads sort, filters and page from the URL", async () => {
  count.mockResolvedValue(120 as never);
  await mount("/c/orders?sort=-size&page=2&f=size:gt:5");

  expect(lastFind()).toMatchObject({ sort: "-size", offset: 50, where: { size: { gt: 5 } } });
  expect(count).toHaveBeenLastCalledWith("orders", { where: { size: { gt: 5 } } });
  expect(q("chip-size-gt").textContent).toContain("Size > 5");
});

it("searches the title after typing and starts at the first page", async () => {
  count.mockResolvedValue(120 as never);
  await mount("/c/orders?page=3");

  const search = q("search") as HTMLInputElement;
  search.value = "ana";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 450));

  expect(lastFind()).toMatchObject({ offset: 0, where: { name: { contains: "ana" } } });
  expect(router.currentRoute.value.query).toMatchObject({ q: "ana" });
  expect(router.currentRoute.value.query.page).toBeUndefined();
});

it("removes a filter with its chip", async () => {
  await mount("/c/orders?f=size:gt:5");

  q("chip-remove-size-gt").click();
  await settle();

  expect(lastFind()).toMatchObject({ where: {} });
  expect(router.currentRoute.value.query.f).toBeUndefined();
});

it("edits a filter with its chip", async () => {
  await mount("/c/orders?f=size:gt:5");

  q("chip-edit-size-gt").click();
  await settle();
  const value = q("filter-value") as HTMLInputElement;
  value.value = "8";
  value.dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
  q("filter-apply").click();
  await settle();

  expect(lastFind()).toMatchObject({ where: { size: { gt: 8 } } });
  expect([router.currentRoute.value.query.f].flat()).toEqual(["size:gt:8"]);
});

it("stores the column order the editor drags", async () => {
  await mount();

  q("head-size").dispatchEvent(new Event("dragstart", { bubbles: true }));
  q("head-name").dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
  q("head-name").dispatchEvent(new Event("drop", { bubbles: true, cancelable: true }));
  await settle();

  const heads = [...document.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
  expect(heads).toEqual(["", "Size", "Name", "Status", "Row actions"]);
  expect(JSON.parse(localStorage.getItem("tenon-table-columns:orders")!)).toEqual([
    "size",
    "name",
    "status",
  ]);
});

it("resets the columns and keeps the sort", async () => {
  localStorage.setItem("tenon-table-columns:orders", JSON.stringify(["size"]));
  await mount("/c/orders?sort=name");

  q("display-button").click();
  await settle();
  q("display-reset").click();
  await settle();

  const heads = [...document.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
  expect(heads).toEqual(["", "Name", "Size", "Status", "Row actions"]);
  expect(router.currentRoute.value.query.sort).toBe("name");
});

async function openExport() {
  q("table-options").click();
  await settle();
  q("export-csv").click();
  await settle();
}

const typeInto = (testid: string, value: string, event = "input") => {
  const input = q(testid) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event(event));
};

async function exportAs(scope: string, options: { separator?: string; pick?: string[] } = {}) {
  await openExport();
  for (const testid of [`export-scope-${scope}`, ...(options.pick ?? [])]) q(testid).click();
  if (options.separator) typeInto("export-separator", options.separator);
  await settle();
  q("export-submit").click();
  await settle();
  return (download.mock.calls.at(-1)![1] as string).split("\r\n").filter(Boolean);
}

it("exports all results with the filters and remembers the separator", async () => {
  count.mockResolvedValue(120 as never);
  await mount("/c/orders?f=size:gt:1");
  find.mockClear();

  const lines = await exportAs("all", { separator: "|" });

  expect(lines[0]).toBe("\uFEFFName|Size|Status");
  expect(lastFind()).toMatchObject({ where: { size: { gt: 1 } }, limit: 200, offset: 0 });
  expect(localStorage.getItem("tenon-csv-separator")).toBe("|");
  expect(q("export-sheet")).toBeNull();
});

it("reads the page again and keeps only the selected rows", async () => {
  await mount();
  find.mockClear();

  expect(await exportAs("page")).toHaveLength(4);
  expect(lastFind()).toMatchObject({ limit: 50, offset: 0 });
  await select("d1");
  const lines = await exportAs("selected");

  expect(lines.slice(1)).toEqual(["Order 1,1,Draft"]);
});

it("exports all fields as raw values with the keys as headers", async () => {
  await mount();

  const lines = await exportAs("page", { pick: ["export-fields-all", "export-values-raw"] });

  expect(lines[0]).toBe("\uFEFFid,name,size,createdAt,updatedAt,status");
  expect(lines[1]).toBe("d0,Order 0,0,,2026-12-01T10:00:00.000Z,draft");
  expect(lastFind()).toMatchObject({ populate: {} });
});

it("exports another language of a localized collection", async () => {
  schema.value = {
    localization: { locales: ["en", "de"], defaultLocale: "en" },
    collections: { orders: { ...schema.value.collections!.orders, localized: true } },
  } as never;
  await mount();
  await openExport();

  typeInto("export-locale", "de", "change");
  await settle();
  q("export-submit").click();
  await settle();

  expect(lastFind()).toMatchObject({ locale: "de", fallback: true });
  expect(download).toHaveBeenCalled();
});

it("shows the rows read so far on the export button", async () => {
  count.mockResolvedValue(450 as never);
  await mount();
  find
    .mockImplementationOnce((async () => docs(200)) as never)
    .mockImplementationOnce((() => new Promise(() => {})) as never);
  await openExport();

  q("export-submit").click();
  await settle();

  expect(q("export-submit").textContent).toContain("Exporting 200 / 450");
  expect(q("export-submit").hasAttribute("disabled")).toBe(true);
});

it("goes to another page", async () => {
  count.mockResolvedValue(120 as never);
  await mount();

  q("page-next").click();
  await settle();

  expect(lastFind()).toMatchObject({ offset: 50 });
  expect(router.currentRoute.value.query.page).toBe("2");
});

it("changes the page size, starts at the first page and remembers the size", async () => {
  count.mockResolvedValue(120 as never);
  await mount("/c/orders?page=2");

  const size = q("page-size") as HTMLSelectElement;
  size.value = "100";
  size.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();

  expect(lastFind()).toMatchObject({ limit: 100, offset: 0 });
  expect(router.currentRoute.value.query.page).toBeUndefined();
  expect(localStorage.getItem("tenon-table-page-size")).toBe("100");
});

it("shows the bulk bar for selected rows and clears it", async () => {
  await mount();
  expect(q("bulk-bar")).toBeNull();

  q("select-d0").click();
  await nextTick();
  q("select-d2").click();
  await nextTick();

  expect(q("bulk-count").textContent).toBe("2 selected");
  q("bulk-clear").click();
  await nextTick();
  expect(q("bulk-bar")).toBeNull();
});

it("deletes the selected rows after the editor confirms the count", async () => {
  await mount();

  await select("d0", "d1");
  q("bulk-delete").click();
  await settle();
  expect(document.body.textContent).toContain("Delete 2 entries?");
  expect(bulk).not.toHaveBeenCalled();

  confirmDelete();
  await settle();

  expect(bulk).toHaveBeenCalledWith("orders", "delete", ["d0", "d1"], {});
  expect(q("bulk-bar")).toBeNull();
});

it("publishes the selected rows in one request", async () => {
  await mount();

  await select("d0", "d2");
  q("bulk-publish").click();
  await settle();

  expect(bulk).toHaveBeenCalledWith("orders", "publish", ["d0", "d2"], {});
});

it("asks once for the links a delete would break, then deletes those rows too", async () => {
  bulk.mockResolvedValueOnce({
    done: ["d0"],
    failed: ["d1", "d2"].map((id) => ({
      id,
      status: 409,
      message: "Deleting this content will break links",
      code: "LINKED_CONTENT",
      references: [{ collection: "pages", id: `p-${id}`, field: "link" }],
    })),
  } as never);
  await mount();

  await select("d0", "d1", "d2");
  q("bulk-delete").click();
  await settle();
  confirmDelete();
  await settle();

  expect(linkedDeletion.value?.references.map((r) => r.id)).toEqual(["p-d1", "p-d2"]);
  linkedDeletion.value!.finish(true);
  await settle();

  expect(bulk).toHaveBeenLastCalledWith("orders", "delete", ["d1", "d2"], {
    allowBrokenLinks: true,
  });
});

it("hides publish and delete for a user who may do neither", async () => {
  schema.value.collections!.orders!.access = { update: false, delete: false };
  await mount();

  q("select-d0").click();
  await nextTick();

  expect(q("bulk-publish")).toBeNull();
  expect(q("bulk-delete")).toBeNull();
});

it("hides publish for a collection without drafts", async () => {
  schema.value.collections!.orders!.drafts = false;
  await mount();

  q("select-d0").click();
  await nextTick();

  expect(q("bulk-publish")).toBeNull();
  expect(q("bulk-delete")).not.toBeNull();
});

it("says so when a filter matches nothing, and clears it", async () => {
  find.mockResolvedValue([] as never);
  count.mockResolvedValue(0 as never);
  await mount("/c/orders?f=size:gt:5");

  expect(q("table-empty").textContent).toContain("No matches");
  q("clear-filters").click();
  await settle();
  expect(router.currentRoute.value.query.f).toBeUndefined();
});

it("keeps the keys that belong to others when it writes the URL", async () => {
  await mount("/c/orders?ref=pages:1");

  q("sort-name").click();
  await settle();

  expect(router.currentRoute.value.query).toMatchObject({ ref: "pages:1", sort: "name" });
});

it("saves the sort on screen as the custom order after a yes, and then shows the custom order", async () => {
  schema.value.collections!.orders!.orderable = true;
  const reorder = vi.spyOn(client, "reorder").mockResolvedValue();
  await mount("/c/orders?sort=name");
  expect(lastFind()).toMatchObject({ sort: "name" });

  q("row-d0").dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }),
  );
  await settle();
  pendingConfirm.value!.answer(true);
  await settle();

  expect(reorder).toHaveBeenCalledWith("orders", "d0", { after: "d1" }, { sort: "name" });
  expect(router.currentRoute.value.query.sort).toBeUndefined();
  expect(lastFind()).toMatchObject({ sort: "custom" });
});
