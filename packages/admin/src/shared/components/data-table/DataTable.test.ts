// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App, type Component } from "vue";
import { i18n } from "@/shared/i18n";
import DataTable from "./DataTable.vue";

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

const columns = [
  { key: "name", label: "Name", sortable: true },
  { key: "size", label: "Size" },
];
const rows = [
  { id: "a", name: "Ana", size: 1 },
  { id: "b", name: "Bo", size: 2 },
  { id: "c", name: "Cy", size: 3 },
];

// The table with its two models held by the parent, like a view does.
function mount(props: Record<string, unknown> = {}) {
  const sort = ref<string | undefined>();
  const selected = ref<string[]>([]);
  const open = vi.fn();
  app = createApp(
    defineComponent({
      render: () =>
        h(
          DataTable as Component,
          {
            columns,
            rows,
            selectable: true,
            clickable: true,
            defaultSort: "-updatedAt",
            sort: sort.value,
            "onUpdate:sort": (s: string | undefined) => (sort.value = s),
            selected: selected.value,
            "onUpdate:selected": (s: string[]) => (selected.value = s),
            onOpen: open,
            ...props,
          },
          { "cell-name": ({ row }: { row: { name: string } }) => h("a", { href: "#" }, row.name) },
        ),
    }),
  ).use(i18n);
  app.mount(document.body.appendChild(document.createElement("div")));
  return { sort, selected, open };
}

const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;
const names = () => [...document.querySelectorAll("tbody tr")].map((r) => r.textContent);

it("shows a row for each entry", () => {
  mount();

  expect(names()).toHaveLength(3);
  expect(q("row-b").textContent).toContain("Bo");
});

it("cycles the sort of a header: ascending, descending, default", async () => {
  const { sort } = mount();
  const th = () => q("sort-name").closest("th")!;

  q("sort-name").click();
  await nextTick();
  expect(sort.value).toBe("name");
  expect(th().getAttribute("aria-sort")).toBe("ascending");

  q("sort-name").click();
  await nextTick();
  expect(sort.value).toBe("-name");
  expect(th().getAttribute("aria-sort")).toBe("descending");

  q("sort-name").click();
  await nextTick();
  expect(sort.value).toBeUndefined();
  expect(th().getAttribute("aria-sort")).toBe("none");
});

it("offers no sort on a column that is not sortable", () => {
  mount();

  expect(q("sort-size")).toBeNull();
});

it("selects a row and all rows", async () => {
  const { selected } = mount();

  q("select-b").click();
  await nextTick();
  expect(selected.value).toEqual(["b"]);

  q("select-all").click();
  await nextTick();
  expect(selected.value).toEqual(["a", "b", "c"]);

  q("select-all").click();
  await nextTick();
  expect(selected.value).toEqual([]);
});

it("opens a row on click, but not when a link in it is clicked", async () => {
  const { open } = mount();

  q("row-a").querySelector<HTMLElement>("td:last-child")!.click();
  expect(open).toHaveBeenCalledWith(rows[0]);

  open.mockClear();
  q("row-b").querySelector<HTMLElement>("a")!.click();
  expect(open).not.toHaveBeenCalled();
});

it("shows the empty slot without rows", () => {
  mount({ rows: [] });

  expect(document.body.textContent).not.toContain("Ana");
});

const three = [...columns, { key: "kind", label: "Kind" }];
const drag = (from: string, to: string) => {
  q(`head-${from}`).dispatchEvent(new Event("dragstart", { bubbles: true }));
  q(`head-${to}`).dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
  q(`head-${to}`).dispatchEvent(new Event("drop", { bubbles: true, cancelable: true }));
};

it("moves a column to where it is dropped", () => {
  const reorder = vi.fn();
  mount({ columns: three, reorderable: true, onReorder: reorder });

  drag("name", "kind");
  drag("kind", "name");
  drag("size", "size");

  expect(reorder.mock.calls).toEqual([[["size", "kind", "name"]], [["kind", "name", "size"]]]);
});

it("moves a column with Alt and an arrow key, but not past the ends", () => {
  const reorder = vi.fn();
  mount({ columns: three, reorderable: true, onReorder: reorder });
  const press = (key: string, at: string) =>
    q(`head-${at}`).dispatchEvent(
      new KeyboardEvent("keydown", { key, altKey: true, bubbles: true }),
    );

  press("ArrowRight", "name");
  press("ArrowLeft", "name");
  press("ArrowRight", "kind");

  expect(reorder.mock.calls).toEqual([[["size", "name", "kind"]]]);
});

it("keeps the columns in place unless they are reorderable", () => {
  const reorder = vi.fn();
  mount({ columns: three, onReorder: reorder });

  expect(q("head-name").getAttribute("draggable")).toBeNull();
  drag("name", "kind");
  expect(reorder).not.toHaveBeenCalled();
});

// The checkbox stands for any control in the row that has the focus.
const pressInRow = (key: string, at: string) =>
  q(`select-${at}`).dispatchEvent(
    new KeyboardEvent("keydown", { key, altKey: true, bubbles: true }),
  );

it("moves a row with Alt and an arrow key inside it, but not past the ends", () => {
  const move = vi.fn();
  mount({ movable: () => true, onMove: move });

  pressInRow("ArrowDown", "a");
  pressInRow("ArrowUp", "c");
  pressInRow("ArrowUp", "a");
  pressInRow("ArrowDown", "c");

  expect(move.mock.calls).toEqual([
    [0, 1],
    [2, 1],
  ]);
});

it("keeps a row in place that cannot move", () => {
  const move = vi.fn();
  mount({ movable: (row: { id: string }) => row.id !== "b", onMove: move });

  pressInRow("ArrowDown", "b");

  expect(move).not.toHaveBeenCalled();
  expect(q("row-a").getAttribute("aria-keyshortcuts")).toBe("Alt+ArrowUp Alt+ArrowDown");
  expect(q("row-b").getAttribute("aria-keyshortcuts")).toBeNull();
});
