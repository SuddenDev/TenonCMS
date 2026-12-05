// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, type App } from "vue";
import { i18n } from "@/shared/i18n";
import { availableColumns } from "@/modules/documents/table/columns";
import type { TableFilter } from "@/modules/documents/table/filters";
import TableFilterChips from "./TableFilterChips.vue";
import TableFilterMenu from "./TableFilterMenu.vue";
import type { Choice } from "@/modules/documents/table/composables/useChoices";

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

const columns = availableColumns({
  fields: {
    name: { type: "text" },
    size: { type: "number" },
    day: { type: "date", label: "Pickup" },
    paid: { type: "boolean" },
    kind: { type: "select", options: [{ value: "a", label: "Alpha" }, "b"] },
    author: { type: "relation", collection: "people" },
  },
  drafts: true,
});
const label = (c: { key: string; field?: { label?: unknown } }) => String(c.field?.label ?? c.key);
const fixed: Record<string, Choice[]> = {
  kind: [
    { value: "a", label: "Alpha" },
    { value: "b", label: "b" },
  ],
  paid: [
    { value: "true", label: "Yes" },
    { value: "false", label: "No" },
  ],
  status: [
    { value: "published", label: "Published" },
    { value: "changed", label: "Unpublished changes" },
  ],
};
const people: Choice[] = [
  { value: "p1", label: "Ada" },
  { value: "p2", label: "Bob" },
];
const choices = {
  choices: (c: { key: string }): Choice[] => fixed[c.key] ?? [],
  label: (c: { key: string }, value: string) =>
    [...(fixed[c.key] ?? []), ...people].find((o) => o.value === value)?.label ?? value,
  search: vi.fn(async (_c: unknown, query: string) =>
    people.filter((p) => p.label.toLowerCase().includes(query.toLowerCase())),
  ),
};

function mount(component: object, props: Record<string, unknown>) {
  app = createApp(
    defineComponent({ render: () => h(component, { columns, label, choices, ...props }) }),
  ).use(i18n);
  app.mount(document.body.appendChild(document.createElement("div")));
}

const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;
const frame = () => new Promise((r) => setTimeout(r, 30));
// A day of the month on show, by the number on its button.
const pickDay = (day: string) =>
  [...q("filter-calendar").querySelectorAll<HTMLElement>("*")]
    .find((el) => !el.children.length && el.textContent?.trim() === day)!
    .click();
const type = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
  el.value = value;
  el.dispatchEvent(
    new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
  );
};

it("writes each filter as column, comparison and value", () => {
  const filters: TableFilter[] = [
    { key: "day", op: "after", value: ["2026-12-01"] },
    { key: "size", op: "gte", value: ["3"] },
    { key: "paid", op: "eq", value: ["true"] },
    { key: "kind", op: "in", value: ["a", "b"] },
    { key: "author", op: "notIn", value: ["p2"] },
    { key: "status", op: "eq", value: ["changed"] },
  ];
  mount(TableFilterChips, { filters });

  const text = (key: string, op: string) => q(`chip-${key}-${op}`).textContent!.trim();
  expect(text("day", "after")).toBe("Pickup after Dec 1, 2026");
  expect(text("size", "gte")).toBe("size ≥ 3");
  expect(text("paid", "eq")).toBe("paid is Yes");
  expect(text("kind", "in")).toBe("kind is Alpha, b");
  expect(text("author", "notIn")).toBe("author is not Bob");
  expect(text("status", "eq")).toBe("status is Unpublished changes");
});

it("edits the filter of a chip in place", async () => {
  const filter: TableFilter = { key: "size", op: "gt", value: ["3"] };
  const change = vi.fn();
  mount(TableFilterChips, { filters: [filter], onChange: change });

  q("chip-edit-size-gt").click();
  await frame();
  expect((q("filter-value") as HTMLInputElement).value).toBe("3");
  type(q("filter-op") as HTMLSelectElement, "lte");
  type(q("filter-value") as HTMLInputElement, "7");
  await nextTick();
  q("filter-apply").click();

  expect(change).toHaveBeenCalledWith(filter, { key: "size", op: "lte", value: ["7"] });
});

it("removes the filter of a chip", () => {
  const filter: TableFilter = { key: "name", op: "contains", value: ["ana"] };
  const remove = vi.fn();
  mount(TableFilterChips, { filters: [filter], onRemove: remove });

  q("chip-remove-name-contains").click();

  expect(remove).toHaveBeenCalledWith(filter);
});

it("offers only columns that can be filtered", async () => {
  mount(TableFilterMenu, {
    columns: [...columns, { key: "hero", kind: "media", sortable: false, filterable: false }],
  });

  q("filter-button").click();
  await frame();

  expect(q("filter-column-name")).not.toBeNull();
  expect(q("filter-column-hero")).toBeNull();
});

it("adds a text filter", async () => {
  const add = vi.fn();
  mount(TableFilterMenu, { onAdd: add });

  q("filter-button").click();
  await frame();
  q("filter-column-name").click();
  await nextTick();
  type(q("filter-value") as HTMLInputElement, " ana ");
  await nextTick();
  q("filter-apply").click();

  expect(add).toHaveBeenCalledWith({ key: "name", op: "contains", value: ["ana"] });
});

it("adds a date filter with the chosen comparison", async () => {
  const add = vi.fn();
  mount(TableFilterMenu, { onAdd: add });

  q("filter-button").click();
  await frame();
  q("filter-column-day").click();
  await frame();
  type(q("filter-op") as HTMLSelectElement, "before");
  pickDay("15");
  await nextTick();
  q("filter-apply").click();

  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  expect(add).toHaveBeenCalledWith({ key: "day", op: "before", value: [`${month}-15`] });
});

it("opens the calendar of a date chip at its day", async () => {
  const filter: TableFilter = { key: "day", op: "after", value: ["2026-12-01"] };
  const change = vi.fn();
  mount(TableFilterChips, { filters: [filter], onChange: change });

  q("chip-edit-day-after").click();
  await frame();
  pickDay("24");
  await nextTick();
  q("filter-apply").click();

  expect(change).toHaveBeenCalledWith(filter, { key: "day", op: "after", value: ["2026-12-24"] });
});

it("adds a choice filter with every checked value", async () => {
  const add = vi.fn();
  mount(TableFilterMenu, { onAdd: add });

  q("filter-button").click();
  await frame();
  q("filter-column-kind").click();
  await nextTick();
  expect((q("filter-apply") as HTMLButtonElement).disabled).toBe(true);
  q("filter-choice-a").click();
  q("filter-choice-b").click();
  await nextTick();
  q("filter-apply").click();

  expect(add).toHaveBeenCalledWith({ key: "kind", op: "in", value: ["a", "b"] });
});

it("excludes the checked values with is not", async () => {
  const add = vi.fn();
  mount(TableFilterMenu, { onAdd: add });

  q("filter-button").click();
  await frame();
  q("filter-column-kind").click();
  await nextTick();
  type(q("filter-op") as HTMLSelectElement, "notIn");
  q("filter-choice-b").click();
  await nextTick();
  q("filter-apply").click();

  expect(add).toHaveBeenCalledWith({ key: "kind", op: "notIn", value: ["b"] });
});

it("searches the related documents on the server and keeps the checked ones", async () => {
  const add = vi.fn();
  mount(TableFilterMenu, { onAdd: add });

  q("filter-button").click();
  await frame();
  q("filter-column-author").click();
  await frame();
  expect(choices.search).toHaveBeenLastCalledWith(expect.objectContaining({ key: "author" }), "");
  q("filter-choice-p1").click();
  type(q("filter-search") as HTMLInputElement, "bo");
  await new Promise((r) => setTimeout(r, 300));

  expect(choices.search).toHaveBeenLastCalledWith(expect.anything(), "bo");
  expect(q("filter-choice-p1")).not.toBeNull();
  q("filter-choice-p2").click();
  await nextTick();
  q("filter-apply").click();
  expect(add).toHaveBeenCalledWith({ key: "author", op: "in", value: ["p1", "p2"] });
});

it("adds a yes or no filter and a status at once", async () => {
  const add = vi.fn();
  mount(TableFilterMenu, { onAdd: add });

  q("filter-button").click();
  await frame();
  q("filter-column-paid").click();
  await nextTick();
  q("filter-option-false").click();
  expect(add).toHaveBeenLastCalledWith({ key: "paid", op: "eq", value: ["false"] });

  app!.unmount();
  mount(TableFilterMenu, { onAdd: add });
  q("filter-button").click();
  await frame();
  q("filter-column-status").click();
  await nextTick();
  q("filter-option-changed").click();
  expect(add).toHaveBeenLastCalledWith({ key: "status", op: "eq", value: ["changed"] });
});
