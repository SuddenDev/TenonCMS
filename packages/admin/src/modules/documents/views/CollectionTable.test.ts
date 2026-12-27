// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, effectScope, h, nextTick, ref, type App } from "vue";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import * as sonner from "vue-sonner";
import { client, CmsError, schema } from "@/shared/api";
import { pendingConfirm } from "@/shared/composables/useAction";
import { linkedDeletion } from "@/shared/linked-deletion";
import { i18n } from "@/shared/i18n";
import { providePanes } from "@/shared/composables/usePanes";
import { useLocale } from "@/shared/composables/useLocale";
import { registerOpenDoc } from "@/modules/documents/composables/useOpenDocs";
import { type ChangeView, changeViewKey } from "@/modules/documents/context";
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
vi.mock("@/modules/documents/table/csv", async (original) => ({
  ...(await original<typeof import("@/modules/documents/table/csv")>()),
  downloadCsv: download,
}));

vi.mock("vue-sonner", async (original) => {
  const { toast, ...rest } = await original<typeof import("vue-sonner")>();
  return { ...rest, toast: Object.assign(vi.fn(), toast) };
});
const { toast } = sonner;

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

async function mount(path = "/c/orders", changeView?: ChangeView) {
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
  app.provide(changeViewKey, ref(changeView));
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

// Nested `orders`: "a" holds "a1" and "a2", "a1" holds "a11". "b" holds nothing.
const parents: Record<string, string | null> = { a: null, a1: "a", a2: "a", a11: "a1", b: null };
const treeDoc = (id: string) => ({
  id,
  name: `Order ${id}`,
  size: 1,
  parent: parents[id],
  updatedAt: "2026-12-01T10:00:00.000Z",
  publishedAt: null,
});
type Read = { where: Record<string, unknown>; limit: number; offset?: number };

function nestedOrders(extra: object = {}) {
  sessionStorage.clear();
  const orders = schema.value.collections!.orders!;
  Object.assign(orders, { nested: { parent: "parent" }, ...extra });
  Object.assign(orders.fields, { parent: { type: "relation", collection: "orders" } });
  const holds = (parent: unknown, id: string) =>
    parent && typeof parent === "object" && "in" in parent
      ? (parent.in as unknown[]).includes(parents[id])
      : parents[id] === parent;
  const matching = (where: Read["where"]) =>
    Object.keys(parents)
      .filter((id) => !("parent" in where) || holds(where.parent, id))
      .map(treeDoc);
  find.mockImplementation((async (_: string, { where, limit, offset = 0 }: Read) =>
    matching(where ?? {}).slice(offset, offset + limit)) as never);
  count.mockImplementation(
    (async (_: string, { where }: Read) => matching(where ?? {}).length) as never,
  );
  return vi
    .spyOn(client, "countNested")
    .mockImplementation((async (_: string, ids: string[]) =>
      Object.fromEntries(
        ids.map((id) => [id, Object.values(parents).filter((p) => p === id).length]),
      )) as never);
}
const shownRows = () =>
  [...document.querySelectorAll<HTMLElement>('tr[data-testid^="row-"]')].map((r) =>
    r.dataset.testid!.slice(4),
  );
const click = async (testid: string) => {
  q(testid).click();
  await settle();
};
const press = async (testid: string, key: string) => {
  q(testid).dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, bubbles: true }));
  await settle();
};

it("lists the top level of a nested collection and counts only that for the pages", async () => {
  nestedOrders();
  await mount();

  expect(shownRows()).toEqual(["a", "b"]);
  expect(q("range").textContent).toBe("1–2 of 2");
  expect(q("nested-count-a").textContent).toContain("2 nested");
  expect(q("nested-toggle-b")).toBeNull();
});

it("expands a row level by level, and collapses it", async () => {
  nestedOrders();
  await mount();
  expect(q("nested-toggle-a").getAttribute("aria-expanded")).toBe("false");

  await click("nested-toggle-a");
  await click("nested-toggle-a1");
  expect(shownRows()).toEqual(["a", "a1", "a11", "a2", "b"]);
  expect(q("nested-toggle-a").getAttribute("aria-expanded")).toBe("true");

  await click("nested-toggle-a");
  expect(shownRows()).toEqual(["a", "b"]);
});

it("keeps the expanded rows when the table opens again", async () => {
  nestedOrders();
  await mount();
  await click("nested-toggle-a");
  app!.unmount();
  document.body.innerHTML = "";

  await mount();

  expect(shownRows()).toEqual(["a", "a1", "a2", "b"]);
});

it("shows the page and its expanded levels at once when the table opens again", async () => {
  nestedOrders();
  await mount();
  await click("nested-toggle-a");
  await click("nested-toggle-a1");
  app!.unmount();
  document.body.innerHTML = "";

  const base = find.getMockImplementation()!;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  find.mockImplementation((async (name: string, read: Read) => {
    if (read.where.parent === "a1") await held;
    return base(name, read as never);
  }) as never);
  await mount();
  expect(shownRows()).toEqual([]);

  release();
  await settle();
  expect(shownRows()).toEqual(["a", "a1", "a11", "a2", "b"]);
});

it("shows the page when an expanded level fails to load", async () => {
  nestedOrders();
  sessionStorage.setItem("tenon-table-open:orders", JSON.stringify(["a"]));
  const base = find.getMockImplementation()!;
  find.mockImplementation((async (name: string, read: Read) => {
    if (read.where.parent === "a") throw new Error("Offline");
    return base(name, read as never);
  }) as never);

  await mount();

  expect(shownRows()).toEqual(["a", "b"]);
  expect(q("nested-failed-a").textContent).toContain("Offline");
});

it("switches to the pane view where the collection allows it", async () => {
  const change = vi.fn();
  await mount("/c/orders", change);

  q("table-options").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await click("table-options");
  await click("switch-view");

  expect(change).toHaveBeenCalledWith("pane");
});

it("offers no switch in a collection with a fixed view", async () => {
  await mount();

  q("table-options").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await click("table-options");

  expect(q("export-csv")).not.toBeNull();
  expect(q("switch-view")).toBeNull();
});

it("reserves the space of the button only when a row has nested documents", async () => {
  nestedOrders();
  await mount();
  expect(q("nested-space-b")).not.toBeNull();
  app!.unmount();
  document.body.innerHTML = "";

  vi.spyOn(client, "countNested").mockResolvedValue({ a: 0, b: 0 } as never);
  await mount();
  expect(q("nested-space-b")).toBeNull();
});

it("loads a long level in parts, with a button for the rest", async () => {
  nestedOrders();
  const many = Array.from({ length: 60 }, (_, i) => ({ ...treeDoc("a2"), id: `m${i}` }));
  const base = find.getMockImplementation()!;
  find.mockImplementation((async (name: string, read: Read) =>
    read.where.parent === "a" ? many.slice(0, read.limit) : base(name, read as never)) as never);
  await mount();

  await click("nested-toggle-a");
  expect(shownRows()).toHaveLength(52);
  await click("nested-more-a");

  expect(shownRows()).toHaveLength(62);
  expect(q("nested-more-a")).toBeNull();
});

it("says so when a level does not load, and loads it again", async () => {
  nestedOrders();
  await mount();
  find.mockRejectedValueOnce(new Error("Offline"));

  await click("nested-toggle-a");
  expect(q("nested-failed-a").textContent).toContain("Offline");
  await click("nested-retry-a");

  expect(shownRows()).toEqual(["a", "a1", "a2", "b"]);
});

it("sorts each level the same way", async () => {
  nestedOrders();
  await mount();
  await click("nested-toggle-a");

  await click("sort-name");

  const levels = find.mock.calls.slice(-2).map((c) => c[1] as unknown);
  expect(levels).toEqual([
    expect.objectContaining({ sort: "name", where: { parent: null } }),
    expect.objectContaining({ sort: "name", where: { parent: "a" } }),
  ]);
});

it("lists the matches of every level flat, each with its parent", async () => {
  nestedOrders({ orderable: true });
  const populated = { ...treeDoc("a11"), parent: treeDoc("a1") };
  await mount();
  find.mockResolvedValue([populated] as never);

  await router.replace("/c/orders?f=size:gt:0");
  await settle();

  expect(lastFind()).toMatchObject({ where: { size: { gt: 0 } }, populate: { parent: true } });
  expect(lastFind().where).not.toHaveProperty("parent");
  expect(q("row-a11").textContent).toContain("In Order a1");
  expect(q("nested-toggle-a11")).toBeNull();
  expect(q("row-a11").hasAttribute("data-drag-handle")).toBe(false);
});

it("moves a row within its level at once", async () => {
  nestedOrders({ orderable: true });
  const reorder = vi.spyOn(client, "reorder").mockReset().mockResolvedValue();
  await mount("/c/orders?sort=custom");
  await click("nested-toggle-a");

  await press("row-a1", "ArrowUp");
  await press("row-a2", "ArrowDown");
  expect(reorder).not.toHaveBeenCalled();
  await press("row-a1", "ArrowDown");

  expect(reorder.mock.calls).toEqual([["orders", "a1", { after: "a2" }, undefined]]);
  expect(shownRows()).toEqual(["a", "a2", "a1", "b"]);
});

// The writes of a move to another parent. `own`: the moved document as the server has it.
async function movableOrders(own: object = {}, extra: object = {}) {
  nestedOrders({ orderable: true, ...extra });
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => ({
    ...treeDoc(id),
    ...own,
  })) as never);
  const writes = {
    lock: vi
      .spyOn(client, "lock")
      .mockReset()
      .mockResolvedValue({ mine: true } as never),
    unlock: vi.spyOn(client, "unlock").mockReset().mockResolvedValue(),
    save: vi
      .spyOn(client, "updateDraft")
      .mockReset()
      .mockResolvedValue({} as never),
    live: vi
      .spyOn(client, "update")
      .mockReset()
      .mockResolvedValue({} as never),
    reorder: vi.spyOn(client, "reorder").mockReset().mockResolvedValue(),
  };
  const error = vi.spyOn(toast, "error").mockReset();
  return { ...writes, error };
}
const answer = async (yes: boolean) => {
  pendingConfirm.value!.answer(yes);
  await settle();
};
const at = "2026-12-01T10:00:00.000Z";

it("moves a row out of its parent after a yes, next to the parent", async () => {
  const { save, reorder } = await movableOrders();
  await mount("/c/orders?sort=custom");
  await click("nested-toggle-a");

  await press("row-a1", "ArrowLeft");
  expect(pendingConfirm.value!.question).toBe(
    'Move it from "Order a" to the top level? Its 1 nested document moves with it.',
  );
  expect(save).not.toHaveBeenCalled();
  await answer(true);

  expect(save).toHaveBeenCalledWith("orders", "a1", { parent: null }, { updatedAt: at });
  expect(reorder).toHaveBeenCalledWith("orders", "a1", { after: "a" }, undefined);
});

it("keeps the edit lock after a move, which the document's form MAY hold in another tab", async () => {
  const { lock, unlock } = await movableOrders();
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");
  await answer(true);

  expect(lock).toHaveBeenCalledWith("orders", "b");
  expect(unlock).not.toHaveBeenCalled();
});

it("moves a row into the one above, which is expanded then", async () => {
  const { save, reorder } = await movableOrders();
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");
  await answer(true);

  expect(save).toHaveBeenCalledWith("orders", "b", { parent: "a" }, { updatedAt: at });
  expect(reorder).not.toHaveBeenCalled();
  expect(q("nested-toggle-a").getAttribute("aria-expanded")).toBe("true");
});

it("says why a row and its nested documents do not fit under a parent, and moves nothing", async () => {
  const { save, error } = await movableOrders({}, { nested: { parent: "parent", maxDepth: 3 } });
  Object.assign(parents, { b1: "b", b11: "b1" });
  try {
    await mount("/c/orders?sort=custom");

    await press("row-b", "ArrowRight");
  } finally {
    delete parents.b1;
    delete parents.b11;
  }

  expect(error).toHaveBeenCalledWith(
    '"Order a" cannot hold it, because only 3 levels are allowed.',
  );
  expect(pendingConfirm.value).toBeUndefined();
  expect(save).not.toHaveBeenCalled();
});

it("moves a row whose nested documents just fit under a parent", async () => {
  const { save } = await movableOrders({}, { nested: { parent: "parent", maxDepth: 2 } });
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");
  await answer(true);

  expect(save).toHaveBeenCalledWith("orders", "b", { parent: "a" }, { updatedAt: at });
});

it("writes nothing after a no", async () => {
  const { save, reorder, lock } = await movableOrders();
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");
  await answer(false);

  expect(save).not.toHaveBeenCalled();
  expect(reorder).not.toHaveBeenCalled();
  expect(lock).not.toHaveBeenCalled();
  expect(shownRows()).toEqual(["a", "b"]);
});

type MoveToast = { description: string; action: { label: string; onClick: () => void } };
const moveToasts = () => {
  const warning = vi.spyOn(toast, "warning").mockReset();
  const success = vi.spyOn(toast, "success").mockReset();
  const publish = vi
    .spyOn(client, "publish")
    .mockReset()
    .mockResolvedValue({} as never);
  const shown = () => warning.mock.calls.at(-1)![1] as unknown as MoveToast;
  const publishNow = async () => {
    shown().action.onClick();
    await settle();
  };
  return { warning, success, publish, shown, publishNow };
};
const later = "2026-12-02T10:00:00.000Z";

it("warns that the move of a published document is a draft, and publishes it from there", async () => {
  const { save, live } = await movableOrders({ publishedAt: at });
  save.mockResolvedValue({ updatedAt: later } as never);
  const { warning, success, publish, shown, publishNow } = moveToasts();
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");
  await answer(true);
  expect(warning).toHaveBeenCalledWith(expect.stringContaining("Order a"), expect.anything());
  expect(shown().description).toBe("The move is a draft. Publish the document to put it live.");
  expect(shown().action.label).toBe("Publish now");
  expect(live).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();

  find.mockClear();
  await publishNow();
  expect(publish).toHaveBeenCalledWith("orders", "b", { updatedAt: later });
  expect(success).toHaveBeenCalledWith('"Order b" is published');
  expect(find).toHaveBeenCalled();
});

it("publishes a move in the language it was saved in", async () => {
  await movableOrders({ publishedAt: at, locales: ["en", "de"] }, { localized: true });
  schema.value.localization = { locales: ["en", "de"], defaultLocale: "en" };
  useLocale().locale.value = "de";
  const { publish, publishNow } = moveToasts();
  await mount("/c/orders?sort=custom");
  await press("row-b", "ArrowRight");
  await answer(true);

  useLocale().locale.value = "en";
  await publishNow();

  expect(publish.mock.calls[0]![2]).toMatchObject({ locale: "de" });
  useLocale().locale.value = undefined;
});

it.each([{ hasDraft: true }, { sharedDraft: true }])(
  "says that other unpublished changes go live with the move: %o",
  async (pending) => {
    await movableOrders({ publishedAt: at, ...pending });
    const { shown } = moveToasts();
    await mount("/c/orders?sort=custom");

    await press("row-b", "ArrowRight");
    await answer(true);

    expect(shown().description).toContain("other unpublished changes");
  },
);

it("does not publish changes saved after the move, and says why", async () => {
  const { error } = await movableOrders({ publishedAt: at });
  const { publish, success, publishNow } = moveToasts();
  await mount("/c/orders?sort=custom");
  await press("row-b", "ArrowRight");
  await answer(true);

  publish.mockRejectedValue(new CmsError(409, { code: "CHANGED" }));
  await publishNow();

  expect(error).toHaveBeenCalledWith(expect.stringContaining("changed after the move"));
  expect(success).not.toHaveBeenCalled();
});

it("shows why a publish after a move is refused", async () => {
  const { error } = await movableOrders({ publishedAt: at });
  const { publish, publishNow } = moveToasts();
  await mount("/c/orders?sort=custom");
  await press("row-b", "ArrowRight");
  await answer(true);

  publish.mockRejectedValue(new CmsError(400, { errors: { parent: "Publish the parent first" } }));
  await publishNow();

  expect(error).toHaveBeenCalledWith("Publish the parent first");
});

it("gives a move that needs no publish no warning", async () => {
  await movableOrders();
  const { warning } = moveToasts();
  const shown = vi.mocked(toast).mockReset();
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");
  await answer(true);

  expect(shown).toHaveBeenCalledWith(expect.stringContaining("Order a"));
  expect(warning).not.toHaveBeenCalled();
});

it("refuses a published document below a draft", async () => {
  const { save, error } = await movableOrders();
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => ({
    ...treeDoc(id),
    publishedAt: id === "b" ? at : null,
  })) as never);
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");

  expect(error).toHaveBeenCalledWith(expect.stringContaining("is not published yet"));
  expect(pendingConfirm.value).toBeUndefined();
  expect(save).not.toHaveBeenCalled();
});

it("refuses a document that someone else edits", async () => {
  const { lock, save, error } = await movableOrders();
  lock.mockResolvedValue({ mine: false, user: { name: "Ana" } } as never);
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");
  await answer(true);

  expect(error).toHaveBeenCalledWith("Ana is editing this document.");
  expect(save).not.toHaveBeenCalled();
});

it("refuses a document without a version in the language", async () => {
  const { save, error } = await movableOrders({ locales: ["de"] }, { localized: true });
  schema.value.localization = { locales: ["en", "de"], defaultLocale: "en" };
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");

  expect(error).toHaveBeenCalledWith(expect.stringContaining("has no English version yet"));
  expect(save).not.toHaveBeenCalled();
});

it("shows the stored place when the order fails after the parent was saved", async () => {
  const { reorder, error } = await movableOrders();
  await mount("/c/orders?sort=custom");
  await click("nested-toggle-a");
  reorder.mockRejectedValue(new Error("Offline"));
  find.mockClear();

  await press("row-a1", "ArrowLeft");
  await answer(true);

  expect(error).toHaveBeenCalledWith("Offline");
  expect(find).toHaveBeenCalled();
});

it("changes only the parent in another order than the custom one", async () => {
  const { save, reorder } = await movableOrders();
  await mount("/c/orders?sort=name");
  await click("nested-toggle-a");

  await press("row-a1", "ArrowLeft");
  await answer(true);

  expect(save).toHaveBeenCalled();
  expect(reorder).not.toHaveBeenCalled();
  expect(router.currentRoute.value.query.sort).toBe("name");
});

it("moves no row to another parent for a user who may not change the parent field", async () => {
  const { lock } = await movableOrders();
  Object.assign(schema.value.collections!.orders!.fields.parent!, { access: { update: false } });
  await mount("/c/orders?sort=custom");

  await press("row-b", "ArrowRight");

  expect(lock).not.toHaveBeenCalled();
});

it("asks about the order of the level before a move replaces it", async () => {
  nestedOrders({ orderable: true });
  const reorder = vi.spyOn(client, "reorder").mockReset().mockResolvedValue();
  await mount("/c/orders?sort=name");
  await click("nested-toggle-a");

  await press("row-a1", "ArrowDown");
  expect(pendingConfirm.value!.label).toBe("Replace the order of this level");
  pendingConfirm.value!.answer(true);
  await settle();

  expect(reorder).toHaveBeenCalledWith("orders", "a1", { after: "a2" }, { sort: "name" });
});

it("drops nested rows from the selection when their parent collapses", async () => {
  nestedOrders();
  await mount();
  await click("nested-toggle-a");
  await select("a1", "b");
  expect(q("bulk-count").textContent).toBe("2 selected");

  await click("nested-toggle-a");

  expect(q("bulk-count").textContent).toBe("1 selected");
});

it("starts a nested document from the row menu and shows its level on the way back", async () => {
  nestedOrders();
  await mount("/c/orders?sort=name");

  q("row-menu-b").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await click("row-menu-b");
  await click("nested-add-b");

  expect(router.currentRoute.value.path).toBe("/content/collections/orders/new");
  expect(router.currentRoute.value.query).toEqual({ sort: "name", parent: "b" });
  expect(sessionStorage.getItem("tenon-table-open:orders")).toContain("b");
});

it("offers no nested document on the last level", async () => {
  nestedOrders({ nested: { parent: "parent", maxDepth: 2 } });
  await mount();
  await click("nested-toggle-a");
  const open = async (id: string) => {
    q(`row-menu-${id}`).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await click(`row-menu-${id}`);
  };

  await open("a2");
  expect(q("row-open")).not.toBeNull();
  expect(q("nested-add-a2")).toBeNull();
});

it("offers no nested document to a user who may not create", async () => {
  nestedOrders({ access: { create: false } });
  await mount();

  q("row-menu-b").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await click("row-menu-b");

  expect(q("row-open")).not.toBeNull();
  expect(q("nested-add-b")).toBeNull();
});

it("exports all levels, or the rows on show in their order", async () => {
  nestedOrders();
  await mount();
  await click("nested-toggle-a");

  await openExport();
  expect(q("export-sheet").textContent).toContain("5 rows");
  q("export-submit").click();
  await settle();
  expect((download.mock.calls.at(-1)![1] as string).split("\r\n").filter(Boolean)).toHaveLength(6);

  const lines = await exportAs("page");
  expect(lines.slice(1).map((l) => l.split(",")[0])).toEqual([
    "Order a",
    "Order a1",
    "Order a2",
    "Order b",
  ]);
});

it("moves nothing while the open form of the document has edits that do not save", async () => {
  const { save, error } = await movableOrders();
  await mount("/c/orders?sort=custom");
  const release = vi.fn(async () => {});
  const scope = effectScope();
  scope.run(() =>
    registerOpenDoc({ name: "orders", id: () => "b", hold: async () => false, release }),
  );

  await press("row-b", "ArrowRight");
  scope.stop();

  expect(error).toHaveBeenCalledWith(expect.stringContaining("edits that are not saved"));
  expect(pendingConfirm.value).toBeUndefined();
  expect(save).not.toHaveBeenCalled();
  expect(release).toHaveBeenCalledWith(false);
});
