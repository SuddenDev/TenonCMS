// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App, type Component } from "vue";
import { i18n } from "@/shared/i18n";
import DataTable from "./DataTable.vue";

let app: App | undefined;
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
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
    [{ row: rows[0], after: rows[1], before: rows[2] }],
    [{ row: rows[2], after: rows[0], before: rows[1] }],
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

// Services holds Web, which holds Vue. Contact and Archive hold nothing on show.
const tree = [
  { id: "services", name: "Services", size: 1 },
  { id: "web", name: "Web", size: 1 },
  { id: "vue", name: "Vue", size: 1 },
  { id: "contact", name: "Contact", size: 1 },
  { id: "archive", name: "Archive", size: 1 },
];
const [services, web, vue, contact, archive] = tree;
const levels: Record<string, number> = { web: 1, vue: 2 };
const treeProps = {
  rows: tree,
  level: (row: { id: string }) => levels[row.id] ?? 0,
  movable: () => true,
};

it("moves a row of a tree with the keys: along its level, into the row above and out", () => {
  const move = vi.fn();
  mount({ ...treeProps, onMove: move });

  pressInRow("ArrowDown", "services");
  pressInRow("ArrowRight", "archive");
  pressInRow("ArrowLeft", "vue");
  pressInRow("ArrowDown", "vue");
  pressInRow("ArrowRight", "services");
  pressInRow("ArrowLeft", "archive");

  expect(move.mock.calls).toEqual([
    [{ row: services, after: contact, before: archive }],
    [{ row: archive, parent: contact }],
    [{ row: vue, parent: services, after: web }],
  ]);
});

// happy-dom has no layout, so each row gets 40 px, one below the other.
function layOut() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const row = this.closest("tbody tr");
    const top = row ? [...row.parentElement!.children].indexOf(row) * 40 : 0;
    return new DOMRect(0, top, 500, row ? 40 : 400);
  });
}
const pointer = (type: string, target: EventTarget, x: number, y: number, extra: object = {}) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      isPrimary: true,
      clientX: x,
      clientY: y,
      pointerType: "mouse",
      ...extra,
    }),
  );
const dragRow = async (id: string, dx: number, y: number) => {
  const from = tree.findIndex((r) => r.id === id) * 40 + 20;
  pointer("pointerdown", q(`row-${id}`), 100, from);
  pointer("pointermove", window, 100 + dx, y);
  await nextTick();
};

it("shows where a dragged row lands, and moves it there on the drop", async () => {
  layOut();
  const move = vi.fn();
  const { open } = mount({ ...treeProps, onMove: move });

  // Between Web and Vue there is only the place inside Web.
  await dragRow("contact", 0, 82);
  expect(q("drop-line").style.top).toBe("80px");
  expect(q("row-web").hasAttribute("data-drop-parent")).toBe(true);
  expect(move).not.toHaveBeenCalled();
  pointer("pointerup", window, 100, 82);
  q("row-contact").click();
  await nextTick();

  expect(move.mock.calls).toEqual([[{ row: contact, parent: web, before: vue }]]);
  expect(q("drop-line")).toBeNull();
  expect(open).not.toHaveBeenCalled();
});

it("picks the level by how far the pointer moves sideways", async () => {
  layOut();
  const move = vi.fn();
  mount({ ...treeProps, onMove: move });

  for (const dx of [0, 25, 45, 65]) {
    await dragRow("archive", dx, 118);
    pointer("pointerup", window, 100 + dx, 118);
  }

  expect(move.mock.calls.map(([place]) => [place.parent?.id, place.after?.id])).toEqual([
    [undefined, "services"],
    ["services", "web"],
    ["web", "vue"],
    ["vue", undefined],
  ]);
});

it("takes no row into itself, and nothing where the view refuses it", async () => {
  layOut();
  const move = vi.fn();
  const dropRule = (_: unknown, parent?: { id: string }) => (parent ? undefined : "place");
  mount({ ...treeProps, onMove: move, dropRule });

  await dragRow("services", 60, 100);
  expect(q("drop-line")).toBeNull();
  pointer("pointerup", window, 160, 100);
  await dragRow("contact", 0, 82);
  expect(q("drop-line")).toBeNull();
  pointer("pointerup", window, 100, 82);

  expect(move).not.toHaveBeenCalled();
});

it("marks the parent alone when the place inside it is not known", async () => {
  layOut();
  const move = vi.fn();
  mount({ ...treeProps, onMove: move, holds: (row: { id: string }) => row.id === "contact" });

  await dragRow("archive", 25, 158);
  expect(q("drop-line")).toBeNull();
  expect(q("row-contact").hasAttribute("data-drop-parent")).toBe(true);
  pointer("pointerup", window, 125, 158);

  expect(move).toHaveBeenCalledWith({ row: archive, parent: contact });
});

it("drops nothing after Escape", async () => {
  layOut();
  const move = vi.fn();
  mount({ ...treeProps, onMove: move });

  await dragRow("archive", 0, 10);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await nextTick();
  expect(q("drop-line")).toBeNull();
  pointer("pointerup", window, 100, 10);

  expect(move).not.toHaveBeenCalled();
});

it("starts a drag by touch only after a long press", async () => {
  layOut();
  vi.useFakeTimers();
  mount(treeProps);
  const touch = { pointerType: "touch" };

  pointer("pointerdown", q("row-archive"), 100, 180, touch);
  pointer("pointermove", window, 100, 10, touch);
  vi.advanceTimersByTime(400);
  await nextTick();
  expect(q("drop-line")).toBeNull();

  pointer("pointerdown", q("row-archive"), 100, 180, touch);
  vi.advanceTimersByTime(400);
  pointer("pointermove", window, 100, 10, touch);
  await nextTick();
  expect(q("drop-line")).not.toBeNull();
  pointer("pointercancel", window, 100, 10, touch);
  vi.useRealTimers();
});
