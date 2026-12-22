// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, ref, type App } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { client, schema } from "@/shared/api";
import { i18n } from "@/shared/i18n";
import { providePanes, useLocale } from "@/shared";
import { pendingConfirm } from "@/shared/composables/useAction";
import CollectionPaneList from "./CollectionPaneList.vue";

let app: App | undefined;

const talks = [
  {
    id: "t1",
    title: "Vue",
    kind: "talk",
    featured: true,
    hero: { id: "m1", mimeType: "image/png", src: "/vue.png" },
    updatedAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "t2",
    title: "Nuxt",
    kind: "workshop",
    featured: false,
    hero: null,
    updatedAt: "2026-12-01T09:00:00.000Z",
  },
];

const find = vi.spyOn(client, "find");

beforeEach(() => {
  localStorage.clear();
  find.mockReset().mockImplementation((async () => talks) as never);
  schema.value = {
    collections: {
      talks: {
        titleField: "title",
        thumbnailField: "hero",
        columns: ["title", "kind", "featured"],
        fields: {
          title: { type: "text" },
          kind: { type: "select", options: ["talk", "workshop"] },
          featured: { type: "boolean" },
          hero: { type: "image" },
          summary: { type: "textarea" },
          size: { type: "size" },
        },
      },
    },
  } as never;
});

afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
  useLocale().locale.value = undefined;
  pendingConfirm.value = undefined;
});

let router: ReturnType<typeof createRouter>;

async function mount(path = "/content/collections/talks") {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/content/collections/:name/:id?", component: CollectionPaneList }],
  });
  await router.push(path);
  const View = defineComponent({
    setup() {
      const row = ref<HTMLElement>();
      providePanes(row);
      return () => h("div", { ref: row }, h(RouterView));
    },
  });
  app = createApp(View).use(i18n).use(router).use(createHead());
  app.mount(document.body.appendChild(document.createElement("div")));
  await settle();
}

const settle = () => new Promise((r) => setTimeout(r, 50));
const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;
const lastFind = () => find.mock.calls.at(-1)![1] as Record<string, unknown>;

it("shows the image of the thumbnail field, else the collection icon", async () => {
  await mount();

  expect(lastFind()).toMatchObject({ populate: { hero: true } });
  expect(q("thumb-t1").getAttribute("src")).toBe("/vue.png");
  expect(q("thumb-t2")).toBeNull();
});

it("lists each chosen field on its own line with its label, a dash when it is empty", async () => {
  localStorage.setItem("tenon-pane-layout:talks", "detailed");
  const empty = { id: "t3", title: "Vite", kind: null, updatedAt: "2026-12-01T08:00:00.000Z" };
  find.mockImplementation((async () => [...talks, empty]) as never);
  await mount();

  expect(q("pane-fields-t1").textContent).toContain("Kind");
  expect(q("pane-fields-t1").textContent).toContain("Featured");
  expect(q("pane-value-t1-kind").textContent).toBe("talk");
  expect(q("pane-value-t2-featured")).not.toBeNull();
  expect(q("pane-value-t3-kind").textContent).toBe("—");
});

it("offers only the fields that fit one line of the detailed layout", async () => {
  localStorage.setItem("tenon-pane-layout:talks", "detailed");
  await mount();

  q("pane-options").click();
  await settle();

  expect(q("pane-field-kind")).not.toBeNull();
  expect(q("pane-field-summary")).toBeNull();
  expect(q("pane-field-size")).toBeNull();
});

it("picks the fields in the list options, the same as the table's columns", async () => {
  localStorage.setItem("tenon-pane-layout:talks", "detailed");
  await mount();

  q("pane-options").click();
  await settle();
  q("pane-field-kind").click();
  await settle();

  expect(JSON.parse(localStorage.getItem("tenon-table-columns:talks")!)).toEqual([
    "title",
    "featured",
    "status",
  ]);
  expect(q("pane-value-t1-kind")).toBeNull();
});

it("filters the list on the server and removes the filter again", async () => {
  await mount();

  q("filter-button").click();
  await settle();
  q("filter-column-kind").click();
  await settle();
  q("filter-choice-talk").click();
  await settle();
  q("filter-apply").click();
  await settle();

  expect(lastFind()).toMatchObject({ where: { kind: { in: ["talk"] } } });
  q("chip-remove-kind-in").click();
  await settle();
  expect(lastFind()).toMatchObject({ where: {} });
});

it("loads the next chunk while the end of the list is in view, until a chunk comes back short", async () => {
  let onSeen: IntersectionObserverCallback = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        onSeen = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const doc = (i: number) => ({
    id: `d${i}`,
    title: `Doc ${i}`,
    updatedAt: "2026-12-01T10:00:00.000Z",
  });
  find.mockImplementation((async (_: string, { offset }: { offset: number }) =>
    Array.from({ length: offset ? 10 : 50 }, (_, i) => doc(offset + i))) as never);
  await mount();
  const seen = async () => {
    onSeen([{ isIntersecting: true, time: performance.now() }] as never, {} as never);
    await settle();
  };

  expect(lastFind()).toMatchObject({ offset: 0, limit: 50, sort: "-updatedAt" });
  await seen();

  expect(lastFind()).toMatchObject({ offset: 50, limit: 50 });
  expect(document.body.textContent).toContain("Doc 59");
  expect(q("pane-more").style.display).toBe("none");
  await seen();
  expect(find).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});

it("searches the title on the server", async () => {
  await mount();

  const input = document.querySelector<HTMLInputElement>('input[type="text"]')!;
  input.value = "vue";
  input.dispatchEvent(new Event("input"));
  await new Promise((r) => setTimeout(r, 350));

  expect(lastFind()).toMatchObject({ where: { title: { contains: "vue" } } });
});

const pressAltDown = (testid: string) =>
  q(testid).dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }),
  );

// An orderable `talks` whose custom order has `placed` documents.
function orderable(placed: number, extra: object = {}) {
  Object.assign(schema.value.collections!.talks!, { orderable: true, ...extra });
  vi.spyOn(client, "count").mockResolvedValue(placed);
  return vi.spyOn(client, "reorder").mockResolvedValue();
}

it("lists an orderable collection by last edit until a move gives it a custom order", async () => {
  const reorder = orderable(0);
  await mount();
  expect(lastFind()).toMatchObject({ sort: "-updatedAt" });

  pressAltDown("pane-item-t1");
  await settle();

  expect(reorder).toHaveBeenCalledWith("talks", "t1", { after: "t2" }, { sort: "-updatedAt" });
  expect(lastFind()).toMatchObject({ sort: "custom" });
});

it("lists an orderable collection in its custom order once it has one", async () => {
  const reorder = orderable(2);
  await mount();
  expect(lastFind()).toMatchObject({ sort: "custom" });

  pressAltDown("pane-item-t1");
  await settle();

  expect(reorder).toHaveBeenCalledWith("talks", "t1", { after: "t2" }, undefined);
  expect(
    [...q("pane-list").querySelectorAll("[data-testid^=pane-item-]")].map((e) =>
      e.getAttribute("data-testid"),
    ),
  ).toEqual(["pane-item-t2", "pane-item-t1"]);
});

it("keeps a document in place in the custom order that the editor may not update", async () => {
  const reorder = orderable(2, { access: { update: { kind: "workshop" } } });
  await mount();

  pressAltDown("pane-item-t1");
  await settle();

  expect(reorder).not.toHaveBeenCalled();
  expect(q("pane-item-t1").getAttribute("aria-keyshortcuts")).toBeNull();
  expect(q("pane-item-t2").getAttribute("aria-keyshortcuts")).toBe("Alt+ArrowUp Alt+ArrowDown");
});

it("moves nothing in another order without `update` on every document", async () => {
  const reorder = orderable(0, { access: { update: { kind: "workshop" } } });
  await mount();

  pressAltDown("pane-item-t2");
  await settle();

  expect(reorder).not.toHaveBeenCalled();
  expect(q("pane-item-t2").getAttribute("aria-keyshortcuts")).toBeNull();
});

it("keeps the documents in place in a collection that is not orderable", async () => {
  const reorder = vi.spyOn(client, "reorder").mockResolvedValue();
  await mount();

  expect(lastFind()).toMatchObject({ sort: "-updatedAt" });
  pressAltDown("pane-item-t1");
  await settle();

  expect(reorder).not.toHaveBeenCalled();
});

// A nested `talks`: `t1` holds three talks, `t2` none.
function nested(extra: object = {}) {
  Object.assign(schema.value.collections!.talks!, { nested: { parent: "parent", ...extra } });
  Object.assign(schema.value.collections!.talks!.fields, {
    parent: { type: "relation", collection: "talks", onDelete: "restrict" },
  });
  return vi
    .spyOn(client, "countNested")
    .mockImplementation((async (_: string, ids: string[]) =>
      Object.fromEntries(ids.map((id) => [id, id === "t1" ? 3 : 0]))) as never);
}

const openMenu = async (id: string) => {
  q(`row-menu-${id}`).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  q(`row-menu-${id}`).click();
  await settle();
};

const typeSearch = async (value: string) => {
  const input = document.querySelector<HTMLInputElement>('input[type="text"]')!;
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await new Promise((r) => setTimeout(r, 350));
};

it("lists only the top level of a nested collection", async () => {
  nested();
  await mount();

  expect(lastFind()).toMatchObject({ where: { parent: null } });
});

it("lists every document of a collection that is not nested", async () => {
  await mount();

  expect(lastFind().where).toEqual({});
});

it("shows how many nested items a document holds, and nothing for none", async () => {
  const countNested = nested();
  await mount();

  expect(countNested).toHaveBeenCalledWith("talks", ["t1", "t2"], expect.anything());
  expect(q("nested-count-t1").textContent).toContain("3 nested");
  expect(q("nested-count-t2")).toBeNull();
});

it("names nested items with the labels of the collection", async () => {
  nested({ itemLabels: { singular: "Session", plural: "Sessions" } });
  await mount();

  expect(q("nested-count-t1").textContent).toContain("3 Sessions");
});

it("opens the level of a document from its menu, with breadcrumbs back to the top", async () => {
  nested();
  vi.spyOn(client, "findById").mockResolvedValue({ id: "t1", title: "Vue" } as never);
  await mount();

  await openMenu("t1");
  q("nested-view-t1").click();
  await settle();

  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
  expect(lastFind()).toMatchObject({ where: { parent: "t1" } });
  expect(q("level-crumb-current").textContent).toContain("Vue");
  q("level-crumb-top").click();
  await settle();
  expect(router.currentRoute.value.query).toEqual({});
});

it("offers to view nested items only for a document that has some", async () => {
  nested();
  await mount();

  await openMenu("t2");

  expect(q("nested-view-t2")).toBeNull();
  expect(q("nested-add-t2")).not.toBeNull();
});

it("adds a nested item from the row menu inside that document", async () => {
  nested();
  vi.spyOn(client, "findById").mockResolvedValue({ id: "t2", title: "Nuxt" } as never);
  await mount();

  await openMenu("t2");
  q("nested-add-t2").click();
  await settle();

  expect(router.currentRoute.value.path).toBe("/content/collections/talks/new");
  expect(router.currentRoute.value.query).toEqual({ parent: "t2" });
});

it("offers to add the first item of an empty level", async () => {
  nested();
  vi.spyOn(client, "findById").mockResolvedValue({ id: "t2", title: "Nuxt" } as never);
  find.mockImplementation((async () => []) as never);
  await mount("/content/collections/talks?parent=t2");

  q("level-empty-add").click();
  await settle();

  expect(router.currentRoute.value.path).toBe("/content/collections/talks/new");
  expect(router.currentRoute.value.query).toEqual({ parent: "t2" });
});

it("keeps a search to the current level, and covers every level on request", async () => {
  nested();
  vi.spyOn(client, "findById").mockResolvedValue({ id: "t1", title: "Vue" } as never);
  vi.spyOn(client, "count").mockResolvedValue(0);
  await mount("/content/collections/talks?parent=t1");

  await typeSearch("vue");
  expect(lastFind()).toMatchObject({ where: { parent: "t1", title: { contains: "vue" } } });

  q("levels-all").click();
  await settle();

  expect(router.currentRoute.value.query).toEqual({ parent: "t1", levels: "all" });
  expect(lastFind().where).toEqual({ title: { contains: "vue" } });
});

it("closes the open document when another level opens", async () => {
  nested();
  vi.spyOn(client, "findById").mockResolvedValue({ id: "t1", title: "Vue" } as never);
  await mount("/content/collections/talks/t1");

  await openMenu("t1");
  q("nested-view-t1").click();
  await settle();

  expect(router.currentRoute.value.path).toBe("/content/collections/talks");
  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
});

it("keeps the open document when a search covers every level", async () => {
  nested();
  vi.spyOn(client, "findById").mockResolvedValue({ id: "t3", title: "Vite" } as never);
  vi.spyOn(client, "count").mockResolvedValue(0);
  await mount("/content/collections/talks/t3?parent=t1");

  await typeSearch("vue");
  q("levels-all").click();
  await settle();

  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t3");
  expect(router.currentRoute.value.query).toEqual({ parent: "t1", levels: "all" });
});

it("points to the matches of a search in other levels", async () => {
  nested();
  const count = vi
    .spyOn(client, "count")
    .mockImplementation((async (_: string, { where }: { where: Record<string, unknown> }) =>
      "parent" in where ? 2 : 5) as never);
  await mount();

  await typeSearch("vue");

  expect(count).toHaveBeenCalled();
  expect(q("levels-hint").textContent).toContain("3 more matches in other levels");
  q("levels-hint-show").click();
  await settle();
  expect(router.currentRoute.value.query).toEqual({ levels: "all" });
});

// A chain of talks, each inside the one before: `c1` on the top level, `c2` in `c1`, and so on.
const chainOf = () =>
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => {
    const n = Number(id.slice(1));
    return { id, title: `Level ${n}`, parent: n > 1 ? `c${n - 1}` : null };
  }) as never);

it("shows the path to the level, each crumb opening its level and the last one not a link", async () => {
  nested();
  chainOf();
  await mount("/content/collections/talks?parent=c3");

  expect(q("level-crumb-top").textContent).toContain("talks");
  expect(q("level-crumb-c1").textContent).toContain("Level 1");
  expect(q("level-crumb-c2").textContent).toContain("Level 2");
  expect(q("level-crumb-current").textContent).toContain("Level 3");
  expect(q("level-crumb-current").tagName).not.toBe("BUTTON");
  expect(q("level-crumb-c3")).toBeNull();
  expect(q("level-crumbs").textContent).not.toContain("Edit");

  q("level-crumb-c2").click();
  await settle();
  expect(router.currentRoute.value.query).toEqual({ parent: "c2" });
  expect(q("level-crumb-current").textContent).toContain("Level 2");

  q("level-crumb-top").click();
  await settle();
  expect(router.currentRoute.value.query).toEqual({});
});

it("shows no breadcrumbs on the top level", async () => {
  nested();
  await mount();

  expect(q("level-crumbs")).toBeNull();
});

it("folds the middle of a long path into a menu that opens those levels", async () => {
  nested();
  chainOf();
  await mount("/content/collections/talks?parent=c6");

  expect(q("level-crumb-c1")).toBeNull();
  expect(q("level-crumb-c5").textContent).toContain("Level 5");
  expect(q("level-crumb-current").textContent).toContain("Level 6");

  q("level-crumbs-more").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  q("level-crumbs-more").click();
  await settle();
  q("level-crumb-c2").click();
  await settle();

  expect(router.currentRoute.value.query).toEqual({ parent: "c2" });
});

it("moves nothing while a search covers every level of a nested collection", async () => {
  nested();
  const reorder = orderable(2);
  vi.mocked(client.count).mockResolvedValue(2);
  await mount("/content/collections/talks?levels=all");
  await typeSearch("n");

  pressAltDown("pane-item-t1");
  await settle();

  expect(reorder).not.toHaveBeenCalled();
  expect(q("pane-item-t1").getAttribute("aria-keyshortcuts")).toBeNull();
});

it("moves a document of a nested level in the language of the list", async () => {
  nested();
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  schema.value.collections!.talks!.localized = true;
  useLocale().locale.value = "de";
  const reorder = orderable(2);
  vi.spyOn(client, "findById").mockResolvedValue({ id: "p", title: "Parent" } as never);
  await mount("/content/collections/talks?parent=p");

  pressAltDown("pane-item-t1");
  await settle();

  expect(reorder).toHaveBeenCalledWith(
    "talks",
    "t1",
    { after: "t2" },
    { locale: "de", fallback: true },
  );
});

it("asks to replace the custom order of the level alone in a nested collection", async () => {
  nested();
  orderable(2);
  vi.spyOn(client, "findById").mockResolvedValue({ id: "p", title: "Parent" } as never);
  await mount("/content/collections/talks?parent=p");
  q("pane-options").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  q("pane-options").click();
  await settle();
  q("pane-sort-title").click();
  await settle();

  pressAltDown("pane-item-t1");
  await vi.waitFor(() => expect(pendingConfirm.value).toBeDefined());

  expect(pendingConfirm.value!.label).toBe("Replace the order of this level");
  pendingConfirm.value!.answer(false);
});

// Leaves every later read of `method` open, as on a slow network. `answer()` settles the last one.
function hold(method: "find" | "findById") {
  let settleLast: { resolve: (value: unknown) => void; reject: (error: Error) => void };
  vi.spyOn(client, method).mockImplementation(
    () => new Promise((resolve, reject) => (settleLast = { resolve, reject })) as never,
  );
  return {
    answer: async (value: unknown) => {
      settleLast.resolve(value);
      await settle();
    },
    fail: async (message: string) => {
      settleLast.reject(new Error(message));
      await settle();
    },
  };
}

it("shows the skeleton instead of the level before while a level loads", async () => {
  nested();
  vi.spyOn(client, "findById").mockResolvedValue({ id: "t1", title: "Vue" } as never);
  await mount();
  const list = hold("find");

  await openMenu("t1");
  q("nested-view-t1").click();
  await settle();

  expect(q("pane-loading")).not.toBeNull();
  expect(q("pane-item-t1")).toBeNull();

  await list.answer([{ id: "t3", title: "Vite", updatedAt: "2026-12-01T10:00:00.000Z" }]);
  expect(q("pane-loading")).toBeNull();
  expect(q("pane-item-t3")).not.toBeNull();
});

it("shows only the error when a level fails to load, not the level before", async () => {
  nested();
  await mount("/content/collections/talks?parent=t1");
  const list = hold("find");

  q("level-crumb-top").click();
  await settle();
  await list.fail("Offline");

  expect(q("pane-loading")).toBeNull();
  expect(q("pane-item-t1")).toBeNull();
  expect(document.body.textContent).toContain("Offline");
});

it("shows the skeleton while a search loads", async () => {
  await mount();
  const list = hold("find");

  await typeSearch("vue");

  expect(q("pane-loading")).not.toBeNull();
  await list.answer([talks[0]]);
  expect(q("pane-item-t1")).not.toBeNull();
});

it("shows the skeleton while a picked sort loads", async () => {
  await mount();
  q("pane-options").click();
  await settle();
  hold("find");

  q("pane-sort-title").click();
  await settle();

  expect(q("pane-loading")).not.toBeNull();
});

it("keeps the rows on show while the list reloads after a move", async () => {
  orderable(0);
  await mount();
  hold("find");

  pressAltDown("pane-item-t1");
  await settle();

  expect(lastFind()).toMatchObject({ sort: "custom" });
  expect(q("pane-loading")).toBeNull();
  expect(q("pane-item-t1")).not.toBeNull();
});

it("never loads a level with the search of the one before", async () => {
  nested();
  vi.spyOn(client, "findById").mockResolvedValue({ id: "t1", title: "Vue" } as never);
  vi.spyOn(client, "count").mockResolvedValue(0);
  await mount("/content/collections/talks?parent=t1");
  await typeSearch("vue");
  find.mockClear();

  q("level-crumb-top").click();
  await new Promise((r) => setTimeout(r, 400));

  expect(find.mock.calls.map((call) => (call[1] as { where: unknown }).where)).toEqual([
    { parent: null },
  ]);
});

it("shows no old path in the breadcrumbs while the path to a level loads", async () => {
  nested();
  chainOf();
  await mount("/content/collections/talks?parent=c1");
  const path = hold("findById");

  await router.push("/content/collections/talks?parent=d1");
  await settle();

  expect(q("level-crumb-top")).not.toBeNull();
  expect(q("level-crumb-loading")).not.toBeNull();
  expect(q("level-crumb-current")).toBeNull();

  await path.answer({ id: "d1", title: "Other", parent: null });
  expect(q("level-crumb-loading")).toBeNull();
  expect(q("level-crumb-current").textContent).toContain("Other");
});

it("shows the known path at once when a breadcrumb opens a level above", async () => {
  nested();
  chainOf();
  await mount("/content/collections/talks?parent=c3");
  hold("findById");

  q("level-crumb-c2").click();
  await settle();

  expect(q("level-crumb-loading")).toBeNull();
  expect(q("level-crumb-c1")).not.toBeNull();
  expect(q("level-crumb-current").textContent).toContain("Level 2");
});

it("names the menu entries and an empty level with the labels of the collection", async () => {
  nested({ itemLabels: { singular: "Session", plural: "Sessions" } });
  await mount();

  await openMenu("t1");
  expect(q("nested-view-t1").textContent).toContain("View nested Sessions");
  expect(q("nested-add-t1").textContent).toContain("Add nested Session");

  find.mockImplementation((async () => []) as never);
  q("nested-view-t1").click();
  await settle();
  expect(q("pane-empty").textContent).toContain("No nested Sessions yet");
});

it("tells that a level does not exist instead of offering to add to it", async () => {
  nested();
  vi.spyOn(client, "findById").mockRejectedValue(new Error("Not found"));
  find.mockImplementation((async () => []) as never);
  await mount("/content/collections/talks?parent=gone");

  expect(q("pane-empty").textContent).toContain("This level does not exist");
  expect(q("level-empty-add")).toBeNull();

  q("level-crumb-top").click();
  await settle();
  expect(router.currentRoute.value.query).toEqual({});
});

it("ends the breadcrumbs of a document stored inside itself", async () => {
  nested();
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => ({
    id,
    title: id,
    parent: id === "a" ? "b" : "a",
  })) as never);
  await mount("/content/collections/talks?parent=a");

  expect(q("level-crumb-b")).not.toBeNull();
  expect(q("level-crumb-current").textContent).toContain("a");
});

it.each([
  ["a nested", true],
  ["a flat", false],
])(
  "shows the skeleton, then the rows, when the language of %s collection changes",
  async (_, isNested) => {
    if (isNested) nested();
    Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
    schema.value.collections!.talks!.localized = true;
    useLocale().locale.value = "en";
    await mount();
    const list = hold("find");

    useLocale().locale.value = "de";
    await settle();
    expect(lastFind()).toMatchObject({ locale: "de", fallback: true });
    expect(q("pane-loading")).not.toBeNull();

    await list.answer([{ id: "t9", title: "Neu", updatedAt: "2026-12-01T10:00:00.000Z" }]);
    expect(q("pane-loading")).toBeNull();
    expect(q("pane-item-t9")).not.toBeNull();
  },
);
