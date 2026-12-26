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
  vi.unstubAllGlobals();
});

let router: ReturnType<typeof createRouter>;

// Stands in for the document editor and counts how often one opens.
const documentOpened = vi.fn();
const OpenDocument = defineComponent({
  setup() {
    documentOpened();
    return () => h("div");
  },
});

async function mount(path = "/content/collections/talks") {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/content/collections/:name",
        component: CollectionPaneList,
        children: [{ path: ":id", component: OpenDocument }],
      },
    ],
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

// A nested `talks`. "Services" holds "Web", which holds "Frontend", which holds "Vue" and "React".
const tree: Record<string, { title: string; parent: string | null }> = {
  services: { title: "Services", parent: null },
  about: { title: "About", parent: null },
  web: { title: "Web", parent: "services" },
  frontend: { title: "Frontend", parent: "web" },
  vue: { title: "Vue", parent: "frontend" },
  react: { title: "React", parent: "frontend" },
};
const treeDoc = (id: string) => ({ id, ...tree[id]!, updatedAt: "2026-12-01T10:00:00.000Z" });

// Rows of a level hold their parent's id. Those of every level hold the populated parent.
const treeRows = (where: Record<string, unknown>) =>
  Object.keys(tree)
    .filter((id) => !("parent" in where) || tree[id]!.parent === where.parent)
    .map((id) => {
      const doc = treeDoc(id);
      return "parent" in where || !doc.parent ? doc : { ...doc, parent: treeDoc(doc.parent) };
    });

function nested(extra: object = {}) {
  Object.assign(schema.value.collections!.talks!, { nested: { parent: "parent", ...extra } });
  Object.assign(schema.value.collections!.talks!.fields, {
    parent: { type: "relation", collection: "talks", onDelete: "restrict" },
  });
  find.mockImplementation((async (_: string, { where }: { where: Record<string, unknown> }) =>
    treeRows(where)) as never);
  vi.spyOn(client, "count").mockResolvedValue(0);
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => {
    if (!tree[id]) throw new Error("Not found");
    return treeDoc(id);
  }) as never);
  return vi
    .spyOn(client, "countNested")
    .mockImplementation((async (_: string, ids: string[]) =>
      Object.fromEntries(
        ids.map((id) => [id, Object.values(tree).filter((d) => d.parent === id).length]),
      )) as never);
}

const LIST = "/content/collections/talks";
const at = () => router.currentRoute.value.fullPath;
const click = async (testid: string) => {
  q(testid).click();
  await settle();
};
// The panes on show, from left to right, and the row each one marks as open.
const panes = () =>
  [...document.querySelectorAll<HTMLElement>('[data-testid^="level-pane-"]')].map((e) =>
    e.dataset.testid!.slice("level-pane-".length),
  );
const inPane = (level: string, testid: string) =>
  q(`level-pane-${level}`).querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const openRows = () =>
  [...document.querySelectorAll<HTMLElement>('[aria-current="true"]')].map((e) =>
    e.dataset.testid!.slice("pane-item-".length),
  );
const wheresOf = (calls: unknown[][]) => calls.map((c) => (c[1] as { where: unknown }).where);

const openMenu = async (id: string) => {
  q(`row-menu-${id}`).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await click(`row-menu-${id}`);
};

// Types into the search of the first pane, or of the pane of `level`.
const typeSearch = async (value: string, level?: string) => {
  const root = level ? q(`level-pane-${level}`) : document;
  const input = root.querySelector<HTMLInputElement>('input[type="text"]')!;
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await new Promise((r) => setTimeout(r, 350));
};

// A row as narrow as a phone shows one pane at a time.
const onPhone = () =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: (entries: unknown[]) => void) {}
      observe() {
        this.callback([{ contentRect: { width: 390 } }]);
      }
      unobserve() {}
      disconnect() {}
    },
  );

it("lists only the top level of a nested collection", async () => {
  nested();
  await mount();

  expect(panes()).toEqual(["top"]);
  expect(lastFind()).toMatchObject({ where: { parent: null } });
});

it("lists every document of a collection that is not nested in one pane", async () => {
  await mount(`${LIST}/t1?parent=t2`);

  expect(panes()).toEqual(["top"]);
  expect(lastFind().where).toEqual({});
  expect(openRows()).toEqual(["t1"]);
});

it("shows how many nested items a document holds, and nothing for none", async () => {
  const countNested = nested();
  await mount();

  expect(countNested).toHaveBeenCalledWith("talks", ["services", "about"], expect.anything());
  expect(q("nested-count-services").textContent).toContain("1 nested");
  expect(q("nested-chevron-services")).not.toBeNull();
  expect(q("nested-count-about")).toBeNull();
  expect(q("nested-chevron-about")).toBeNull();
});

it("reserves the space of the chevron only in a list where a document has nested items", async () => {
  nested();
  await mount(`${LIST}/frontend?parent=frontend`);

  expect(q("nested-space-about")).not.toBeNull();
  expect(q("pane-item-vue")).not.toBeNull();
  expect(q("nested-space-vue")).toBeNull();
});

it("names nested items with the labels of the collection", async () => {
  nested({ itemLabels: { singular: "Session", plural: "Sessions" } });
  await mount();

  expect(q("nested-count-services").textContent).toContain("1 Session");
  await openMenu("services");
  expect(q("nested-add-services").textContent).toContain("Add Session");
});

it("opens a document and a pane with its nested documents in one click, level by level", async () => {
  nested();
  await mount();

  await click("pane-item-services");
  expect(at()).toBe(`${LIST}/services?parent=services`);
  expect(panes()).toEqual(["top", "services"]);

  await click("pane-item-web");
  await click("pane-item-frontend");
  expect(at()).toBe(`${LIST}/frontend?parent=frontend`);
  expect(panes()).toEqual(["top", "services", "web", "frontend"]);
  expect(openRows()).toEqual(["services", "web", "frontend"]);
});

it("opens only the document for one without nested documents", async () => {
  nested();
  await mount(`${LIST}/frontend?parent=frontend`);

  await click("pane-item-vue");

  expect(at()).toBe(`${LIST}/vue?parent=frontend`);
  expect(panes()).toEqual(["top", "services", "web", "frontend"]);
  expect(openRows()).toEqual(["services", "web", "frontend", "vue"]);
});

it("closes the deeper panes when another row of an earlier pane opens", async () => {
  nested();
  await mount(`${LIST}/vue?parent=frontend`);

  await click("pane-item-about");

  expect(at()).toBe(`${LIST}/about`);
  expect(panes()).toEqual(["top"]);
  expect(openRows()).toEqual(["about"]);
});

it("restores the panes from the address, and with back and forward", async () => {
  nested();
  await mount(`${LIST}/vue?parent=frontend`);
  expect(panes()).toEqual(["top", "services", "web", "frontend"]);
  expect(q("level-pane-web").textContent).toContain("Web");

  await click("pane-item-web");
  expect(panes()).toEqual(["top", "services", "web"]);

  router.back();
  await settle();
  expect(at()).toBe(`${LIST}/vue?parent=frontend`);
  expect(panes()).toEqual(["top", "services", "web", "frontend"]);

  router.forward();
  await settle();
  expect(panes()).toEqual(["top", "services", "web"]);
});

it("keeps the lists of the panes that stay open when a deeper one opens", async () => {
  nested();
  await mount(`${LIST}/web?parent=web`);
  find.mockClear();

  await click("pane-item-frontend");

  expect(wheresOf(find.mock.calls)).toEqual([{ parent: "frontend" }]);
});

it("keeps the open document, and so its unsaved edits, while the panes next to it change", async () => {
  nested();
  await mount(`${LIST}/vue`);
  documentOpened.mockClear();

  await router.replace(`${LIST}/vue?parent=frontend`);
  await settle();

  expect(panes()).toEqual(["top", "services", "web", "frontend"]);
  expect(documentOpened).not.toHaveBeenCalled();
});

it("shows the first and the last level while the path between them loads", async () => {
  nested();
  const path = hold("findById");
  await mount(`${LIST}?parent=web`);
  expect(panes()).toEqual(["top", "web"]);

  await path.answer(treeDoc("web"));
  await path.answer(treeDoc("services"));
  expect(panes()).toEqual(["top", "services", "web"]);
});

it("offers to add a nested item in the row menu, also in a document without any", async () => {
  nested();
  await mount();

  await openMenu("about");
  await click("nested-add-about");

  expect(at()).toBe(`${LIST}/new?parent=about`);
  expect(panes()).toEqual(["top", "about"]);
  expect(openRows()).toEqual(["about"]);
});

it("creates a document in the level of the pane whose button is used", async () => {
  nested();
  await mount(`${LIST}/vue?parent=frontend`);

  inPane("services", "level-new")!.click();
  await settle();

  expect(at()).toBe(`${LIST}/new?parent=services`);
  expect(panes()).toEqual(["top", "services"]);
});

it("offers to add the first item of an empty level", async () => {
  nested({ itemLabels: { singular: "Session", plural: "Sessions" } });
  await mount(`${LIST}?parent=about`);

  expect(inPane("about", "pane-empty")!.textContent).toContain("No Sessions yet");
  await click("level-empty-add");

  expect(at()).toBe(`${LIST}/new?parent=about`);
});

it("tells that a level does not exist instead of offering to add to it", async () => {
  nested();
  await mount(`${LIST}?parent=gone`);

  expect(inPane("gone", "pane-empty")!.textContent).toContain("This level does not exist");
  expect(q("level-empty-add")).toBeNull();
  expect(inPane("gone", "level-new")).toBeNull();
});

it("ends the panes of a document stored inside itself", async () => {
  nested();
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => ({
    id,
    title: id,
    parent: id === "a" ? "b" : "a",
  })) as never);
  await mount(`${LIST}?parent=a`);

  expect(panes()).toEqual(["top", "b", "a"]);
});

it("searches a level in its own pane and leaves the other panes alone", async () => {
  nested();
  await mount(`${LIST}?parent=services`);
  find.mockClear();

  await typeSearch("w", "services");

  expect(wheresOf(find.mock.calls)).toEqual([{ parent: "services", title: { contains: "w" } }]);
  expect(q("levels-all")).toBeNull();
});

it("covers every level from the first pane, and opens a result where it sits", async () => {
  nested();
  await mount(`${LIST}/about`);
  await typeSearch("v");
  expect(lastFind()).toMatchObject({ where: { parent: null, title: { contains: "v" } } });

  await click("levels-all");
  expect(at()).toBe(`${LIST}/about`);
  expect(lastFind().where).toEqual({ title: { contains: "v" } });
  expect(inPane("top", "pane-item-vue")!.textContent).toContain("In Frontend");

  inPane("top", "pane-item-vue")!.click();
  await settle();
  expect(at()).toBe(`${LIST}/vue?parent=frontend`);
  expect(panes()).toEqual(["top", "services", "web", "frontend"]);
  expect(inPane("top", "pane-item-react")).not.toBeNull();
});

it("points to the matches of a search in other levels", async () => {
  nested();
  vi.spyOn(client, "count").mockImplementation((async (
    _: string,
    { where }: { where: Record<string, unknown> },
  ) => ("parent" in where ? 2 : 5)) as never);
  await mount();

  await typeSearch("vue");

  expect(q("levels-hint").textContent).toContain("3 more matches in other levels");
  await click("levels-hint-show");
  expect(lastFind().where).toEqual({ title: { contains: "vue" } });
});

it("moves nothing while a search covers every level of a nested collection", async () => {
  nested();
  const reorder = orderable(2);
  await mount();
  await typeSearch("e");
  await click("levels-all");

  pressAltDown("pane-item-services");
  await settle();

  expect(reorder).not.toHaveBeenCalled();
  expect(q("pane-item-services").getAttribute("aria-keyshortcuts")).toBeNull();
});

it("moves a document of a nested level in the language of the list", async () => {
  nested();
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  schema.value.collections!.talks!.localized = true;
  useLocale().locale.value = "de";
  const reorder = orderable(2);
  await mount(`${LIST}?parent=frontend`);

  pressAltDown("pane-item-vue");
  await settle();

  expect(reorder).toHaveBeenCalledWith(
    "talks",
    "vue",
    { after: "react" },
    { locale: "de", fallback: true },
  );
});

it("shows every pane in the custom order once a move in one of them creates it", async () => {
  nested();
  orderable(0);
  await mount(`${LIST}?parent=frontend`);
  find.mockClear();

  pressAltDown("pane-item-vue");
  await settle();

  expect(find.mock.calls.map((c) => c[1])).toContainEqual(
    expect.objectContaining({ where: { parent: null }, sort: "custom" }),
  );
});

it("asks to replace the custom order of the level alone in a nested collection", async () => {
  nested();
  orderable(2);
  await mount(`${LIST}?parent=frontend`);
  const options = inPane("frontend", "pane-options")!;
  options.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  options.click();
  await settle();
  await click("pane-sort-title");

  pressAltDown("pane-item-vue");
  await vi.waitFor(() => expect(pendingConfirm.value).toBeDefined());

  expect(pendingConfirm.value!.label).toBe("Replace the order of this level");
  pendingConfirm.value!.answer(false);
});

it("shows no breadcrumbs next to the panes of the levels above", async () => {
  nested();
  await mount(`${LIST}?parent=frontend`);

  expect(q("level-crumbs")).toBeNull();
});

it("asks to select a document next to the list, but not on a phone, where it would hide the list", async () => {
  await mount();
  expect(q("select-document")).not.toBeNull();
  app!.unmount();

  onPhone();
  await mount();
  expect(q("select-document")).toBeNull();
  expect(q("level-pane-top").style.display).not.toBe("none");
});

it("opens a document alone on a phone, and its nested documents with their own button", async () => {
  onPhone();
  nested();
  await mount();

  await click("pane-item-services");
  expect(at()).toBe(`${LIST}/services`);

  await router.push(LIST);
  await settle();
  documentOpened.mockClear();
  await click("nested-open-services");
  expect(at()).toBe(`${LIST}?parent=services`);
  expect(documentOpened).not.toHaveBeenCalled();
  expect(inPane("services", "pane-item-web")).not.toBeNull();
});

it("shows the path to the level on a phone, each crumb opening its level", async () => {
  onPhone();
  nested();
  await mount(`${LIST}?parent=frontend`);

  expect(inPane("top", "level-crumbs")).toBeNull();
  expect(inPane("frontend", "level-crumb-current")!.textContent).toContain("Frontend");
  // More than one level above sits in a menu, which opens outside the panes.
  const more = inPane("frontend", "level-crumbs-more")!;
  more.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  more.click();
  await settle();
  await click("level-crumb-services");
  expect(at()).toBe(`${LIST}?parent=services`);

  inPane("services", "level-crumb-top")!.click();
  await settle();
  expect(at()).toBe(LIST);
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

it("shows a skeleton in the new pane while its level loads, and the error when that fails", async () => {
  nested();
  await mount();
  const list = hold("find");

  await click("pane-item-services");
  expect(inPane("services", "pane-loading")).not.toBeNull();
  expect(inPane("top", "pane-item-services")).not.toBeNull();

  await list.fail("Offline");
  expect(inPane("services", "pane-loading")).toBeNull();
  expect(q("level-pane-services").textContent).toContain("Offline");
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
