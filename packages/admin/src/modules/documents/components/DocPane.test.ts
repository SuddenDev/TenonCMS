// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, ref, type App } from "vue";
import { createMemoryHistory, createRouter, RouterView, type RouteLocationRaw } from "vue-router";
import { toast } from "vue-sonner";
import { client, CmsError, schema } from "@/shared/api";
import { pendingConfirm } from "@/shared/composables/useAction";
import { linkedDeletion } from "@/shared/linked-deletion";
import { i18n } from "@/shared/i18n";
import { providePanes } from "@/shared/composables/usePanes";
import { useLocale } from "@/shared/composables/useLocale";
import { usePerspective } from "@/shared/composables/usePerspective";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { reloadKey, tableBackKey } from "@/modules/documents/context";
import { holdDoc } from "@/modules/documents/composables/useOpenDocs";
import { parentsChanged } from "@/modules/documents/levels/composables/useParentGate";
import DocPane from "./DocPane.vue";

vi.mock("vue-sonner", () => ({ toast: vi.fn() }));

let app: App | undefined;
let router: ReturnType<typeof createRouter>;
const reloadList = vi.fn();

// A nested `talks`: `t1` holds three talks, `t2` none.
beforeEach(() => {
  schema.value = {
    collections: {
      talks: {
        titleField: "title",
        drafts: false,
        nested: { parent: "parent" },
        fields: {
          title: { type: "text" },
          parent: { type: "relation", collection: "talks", onDelete: "restrict" },
        },
      },
    },
  } as never;
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => ({
    id,
    title: id,
  })) as never);
  vi.spyOn(client, "find").mockResolvedValue([] as never);
  vi.spyOn(client, "lock").mockResolvedValue({} as never);
  vi.spyOn(client, "unlock").mockResolvedValue({} as never);
  vi.spyOn(client, "countNested").mockImplementation((async (_: string, ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, id === "t1" ? 3 : 0]))) as never);
});

afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
  pendingConfirm.value = undefined;
  linkedDeletion.value = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.mocked(toast).mockReset();
  reloadList.mockReset();
  useLocale().locale.value = undefined;
});

// `back`: the table the document was opened from.
async function mount(path: string, props: Record<string, unknown> = {}, back?: RouteLocationRaw) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/content/collections/:name/:id",
        component: defineComponent({
          setup() {
            return () => h(DocPane, { name: "talks", id: path.split(/[/?]/)[4]!, ...props });
          },
        }),
      },
      { path: "/presentation/collections/:name/:id", component: { render: () => null } },
    ],
  });
  await router.push(path);
  const View = defineComponent({
    setup() {
      const row = ref<HTMLElement>();
      providePanes(row);
      return () => h(TooltipProvider, () => h("div", { ref: row }, h(RouterView)));
    },
  });
  app = createApp(View).use(i18n).use(router).use(createHead());
  app.provide(reloadKey, reloadList);
  if (back) app.provide(tableBackKey, ref(back));
  app.mount(document.body.appendChild(document.createElement("div")));
  await settle();
}

const settle = () => new Promise((r) => setTimeout(r, 50));

// A row as narrow as a phone shows one pane at a time, so no list shows next to the document.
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
const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);

it("tells on a phone that a document has nested items and opens their level", async () => {
  onPhone();
  await mount("/content/collections/talks/t1");

  expect(q("nested-notice")!.textContent).toContain("3");
  q("nested-notice")!.click();
  await settle();

  expect(router.currentRoute.value.path).toBe("/content/collections/talks");
  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
});

it("shows no notice for a document without nested items", async () => {
  await mount("/content/collections/talks/t2");

  expect(q("nested-notice")).toBeNull();
});

it("shows no notice for a new document", async () => {
  await mount("/content/collections/talks/new?parent=t1");

  expect(q("nested-notice")).toBeNull();
});

it("shows the notice in a reference pane too", async () => {
  await mount("/content/collections/talks/t2", { id: "t1", closable: true });

  expect(q("nested-notice")).not.toBeNull();
});

it("counts nested items like the list, with the default language for untranslated ones", async () => {
  onPhone();
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  schema.value.collections!.talks!.localized = true;
  useLocale().locale.value = "de";
  // The nested items of `t1` exist only in English.
  vi.mocked(client.countNested).mockImplementation((async (
    _: string,
    ids: string[],
    options: { fallback?: boolean },
  ) => Object.fromEntries(ids.map((id) => [id, options.fallback ? 3 : 0]))) as never);
  await mount("/content/collections/talks/t1");

  expect(q("nested-notice")).not.toBeNull();
});

// Each talk sits in the parent given here, else on the top level.
const withParents = (parents: Record<string, string>) =>
  vi.mocked(client.findById).mockImplementation((async (_: string, id: string) => ({
    id,
    title: id,
    parent: parents[id] ?? null,
  })) as never);

const pressSave = () =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true }));

it("moves the list to the level of the open document when a save moves it", async () => {
  withParents({ t2: "t1" });
  vi.spyOn(client, "update").mockResolvedValue({ id: "t2", title: "t2", parent: null } as never);
  await mount("/content/collections/talks/t2?parent=t1");
  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });

  pressSave();

  await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({}));
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t2");
  expect(toast).toHaveBeenCalledWith("Moved to the top level");
});

it("moves the list to the level of a document opened from another level, without a toast", async () => {
  withParents({ t3: "t1" });
  await mount("/content/collections/talks/t3");

  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t3");
  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
  expect(toast).not.toHaveBeenCalled();
});

it("moves the list to the parent of the default language for an untranslated document", async () => {
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  schema.value.collections!.talks!.localized = true;
  useLocale().locale.value = "de";
  vi.mocked(client.findById).mockImplementation((async (
    _: string,
    id: string,
    options: { locale?: string },
  ) =>
    options.locale === "en"
      ? { id, title: id, parent: "t1", locales: ["en"] }
      : { id, locales: ["en"] }) as never);
  await mount("/content/collections/talks/t3");

  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
});

it("opens the level of the nested documents next to a document that has some", async () => {
  withParents({ t1: "t0" });
  await mount("/content/collections/talks/t1");

  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
  expect(q("nested-notice")).toBeNull();
  await openActions();
  expect(q("doc-view-nested")).toBeNull();
  expect(q("doc-add-nested")).not.toBeNull();
});

it("leaves the level of a document without nested documents for the one it sits in", async () => {
  withParents({ t2: "t1" });
  await mount("/content/collections/talks/t2?parent=t2");

  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
});

it("tells where a save moved a document whose nested documents stay open", async () => {
  withParents({ t1: "t0" });
  vi.spyOn(client, "update").mockResolvedValue({ id: "t1", title: "t1", parent: "t2" } as never);
  await mount("/content/collections/talks/t1?parent=t1");

  pressSave();

  await vi.waitFor(() => expect(toast).toHaveBeenCalledWith('Moved under "t2"'));
  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
});

it("keeps the list where it is for a document the route does not open", async () => {
  withParents({ t3: "t1" });
  await mount("/content/collections/talks/t2", { id: "t3", closable: true });

  expect(router.currentRoute.value.query).toEqual({});
});

it("moves the list to the level a new document gets on its first save", async () => {
  schema.value.collections!.talks!.drafts = true;
  vi.spyOn(client, "createDraft").mockResolvedValue({
    id: "t9",
    title: "New",
    parent: "t2",
    publishedAt: null,
  } as never);
  await mount("/content/collections/talks/new");

  const title = q("text-input") as HTMLInputElement;
  title.value = "New";
  title.dispatchEvent(new Event("input"));

  await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({ parent: "t2" }));
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t9");
  expect(toast).toHaveBeenCalledWith('Moved under "t2"');
});

it("shows a skeleton while the document loads, and no title of a missing one", async () => {
  let answer: (doc: unknown) => void = () => {};
  vi.mocked(client.findById).mockImplementation((() => new Promise((r) => (answer = r))) as never);
  await mount("/content/collections/talks/t2");

  expect(q("doc-skeleton")).not.toBeNull();
  expect(document.body.textContent).not.toContain("Untitled");

  answer({ id: "t2", title: "Nuxt", parent: null });
  await settle();
  expect(q("doc-skeleton")).toBeNull();
  expect(document.body.textContent).toContain("Nuxt");
});

it("shows a skeleton while another language loads", async () => {
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  schema.value.collections!.talks!.localized = true;
  useLocale().locale.value = "en";
  await mount("/content/collections/talks/t2");
  expect(q("doc-skeleton")).toBeNull();
  vi.mocked(client.findById).mockImplementation((() => new Promise(() => {})) as never);

  useLocale().locale.value = "de";
  await settle();

  expect(q("doc-skeleton")).not.toBeNull();
});

it("shows no skeleton for a new document", async () => {
  await mount("/content/collections/talks/new");

  expect(q("doc-skeleton")).toBeNull();
  expect(q("text-input")).not.toBeNull();
});

it("shows why a document did not load and loads it again on request", async () => {
  vi.mocked(client.findById).mockRejectedValue(new Error("Offline"));
  await mount("/content/collections/talks/t2");

  expect(q("doc-skeleton")).toBeNull();
  expect(q("doc-failure")!.textContent).toContain("Offline");

  withParents({});
  q("doc-retry")!.click();
  await settle();
  expect(q("doc-failure")).toBeNull();
  expect(q("text-input")).not.toBeNull();
});

it("keeps the level a document with nested items sits in on a phone, so Back leads there", async () => {
  onPhone();
  withParents({ t1: "t0" });
  await mount("/content/collections/talks/t1?parent=t1");

  expect(router.currentRoute.value.query).toEqual({ parent: "t0" });
});

it("names the notice button with the labels of the collection", async () => {
  onPhone();
  schema.value.collections!.talks!.nested = {
    parent: "parent",
    itemLabels: { singular: "Session", plural: "Sessions" },
  };
  await mount("/content/collections/talks/t1");

  expect(q("nested-notice")!.textContent).toContain("View Sessions");
});

it("blocks the delete button only while the document has nested items", async () => {
  await mount("/content/collections/talks/t1");
  expect(q("doc-delete-blocked")).not.toBeNull();
  expect(q("doc-delete")).toBeNull();

  app!.unmount();
  document.body.innerHTML = "";
  await mount("/content/collections/talks/t2");
  expect(q("doc-delete-blocked")).toBeNull();
  expect(q("doc-delete")).not.toBeNull();
});

// The state of a talk per language: `draft` or `live`. A missing language has no version.
type States = Record<string, "draft" | "live">;

// Localized `talks` with drafts, edited in German. `t2` sits inside `t1` in English.
function german(
  states: Record<string, States>,
  { fallback = false, parents = { t2: "t1" } as Record<string, string> } = {},
) {
  Object.assign(schema.value, {
    localization: { locales: ["en", "de"], defaultLocale: "en", fallback },
  });
  Object.assign(schema.value.collections!.talks!, { localized: true, drafts: true });
  useLocale().locale.value = "de";
  vi.mocked(client.findById).mockImplementation((async (
    _: string,
    id: string,
    options: { locale?: string; fallback?: boolean } = {},
  ) => {
    const own = states[id]!;
    const locale = options.locale ?? "en";
    const read = !own[locale] && options.fallback ? "en" : locale;
    return {
      id,
      title: own[read] ? `${id} ${read}` : null,
      parent: (own[read] && parents[id]) || null,
      publishedAt: own[read] === "live" ? "2026-12-01T10:00:00.000Z" : null,
      hasDraft: own[read] === "draft",
      locales: Object.keys(own),
    };
  }) as never);
}

const publishButton = () => q("doc-publish") as HTMLButtonElement;

it("asks to save the parent first, and locks a first translation until it is saved", async () => {
  const states: Record<string, States> = { t1: { en: "live" }, t2: { en: "live" } };
  german(states);
  await mount("/content/collections/talks/t2?parent=t1");

  expect(q("parent-notice")!.textContent).toContain("Save the parent first");
  expect(q("parent-notice")!.textContent).toContain("t1 en");
  expect(q("doc-fields")!.hasAttribute("inert")).toBe(true);
  expect(publishButton().disabled).toBe(true);

  // Another pane saves the parent.
  states.t1!.de = "draft";
  parentsChanged();
  await settle();
  expect(q("parent-notice")!.textContent).toContain("Publish the parent first");
  expect(q("doc-fields")!.hasAttribute("inert")).toBe(false);

  states.t1!.de = "live";
  parentsChanged();
  await settle();
  expect(q("parent-notice")).toBeNull();
});

it("opens the parent in place of the document, and keeps the level the document sits in", async () => {
  german({ t1: { en: "live" }, t2: { en: "live" } });
  const open = vi.fn();
  await mount("/content/collections/talks/t2?parent=t1&ref=talks:t3", { open });

  q("parent-notice-open")!.click();
  await settle();

  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t1");
  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
  expect(open).not.toHaveBeenCalled();
});

it("opens the parent in place of the document and the panes next to it from the table", async () => {
  german({ t1: { en: "live" }, t2: { en: "live" } });
  const back = { path: "/content/collections/talks", query: { sort: "title" } };
  await mount("/content/collections/talks/t2?sort=title&ref=talks:t3", {}, back);

  q("parent-notice-open")!.click();
  await settle();

  expect(router.currentRoute.value.fullPath).toBe("/content/collections/talks/t1?sort=title");
});

it("opens the parent next to the page in the visual editor", async () => {
  german({ t1: { en: "live" }, t2: { en: "live" } });
  await mount("/content/collections/talks/t2", { previewing: true });

  q("parent-notice-open")!.click();
  await settle();

  expect(router.currentRoute.value.path).toBe("/presentation/collections/talks/t1");
});

it("saves a first translation in the parent of the default language, and the list keeps its level", async () => {
  german({ t1: { en: "live", de: "live" }, t2: { en: "live" } });
  const updateDraft = vi.spyOn(client, "updateDraft").mockResolvedValue({
    id: "t2",
    title: "Neu",
    parent: "t1",
    publishedAt: null,
    hasDraft: true,
    locales: ["en", "de"],
  } as never);
  await mount("/content/collections/talks/t2?parent=t1");
  expect(updateDraft).not.toHaveBeenCalled();

  const title = q("text-input") as HTMLInputElement;
  title.value = "Neu";
  title.dispatchEvent(new Event("input", { bubbles: true }));
  await settle();
  pressSave();
  await settle();

  expect(updateDraft.mock.calls[0]![2]).toMatchObject({ title: "Neu", parent: "t1" });
  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
});

it("allows drafts, but no publish, under a parent that is only a draft", async () => {
  german({ t1: { en: "live", de: "draft" }, t2: { en: "live", de: "draft" } });
  await mount("/content/collections/talks/t2?parent=t1");

  expect(q("parent-notice")!.textContent).toContain("Publish the parent first");
  expect(q("doc-fields")!.hasAttribute("inert")).toBe(false);
  expect(publishButton().disabled).toBe(true);
});

it("keeps a live document publishable after its parent was unpublished", async () => {
  german({ t1: { en: "live", de: "draft" }, t2: { en: "live", de: "live" } });
  await mount("/content/collections/talks/t2?parent=t1");

  expect(q("parent-notice")).toBeNull();
});

it("shows no parent notice where the site falls back to the default language", async () => {
  german({ t1: { en: "live" }, t2: { en: "live" } }, { fallback: true });
  await mount("/content/collections/talks/t2?parent=t1");

  expect(q("parent-notice")).toBeNull();
  expect(q("doc-fields")!.hasAttribute("inert")).toBe(false);
});

it("locks a new document inside a parent without a version in the language", async () => {
  german({ t1: { en: "live" } });
  await mount("/content/collections/talks/new?parent=t1");

  expect(q("parent-notice")!.textContent).toContain("Save the parent first");
  expect(q("doc-fields")!.hasAttribute("inert")).toBe(true);
});

it("asks to publish the parent first without languages, too", async () => {
  schema.value.collections!.talks!.drafts = true;
  vi.mocked(client.findById).mockImplementation((async (_: string, id: string) => ({
    id,
    title: id,
    parent: id === "t2" ? "t1" : null,
    publishedAt: null,
    hasDraft: true,
  })) as never);
  await mount("/content/collections/talks/t2?parent=t1");

  expect(q("parent-notice")!.textContent).toContain("Publish the parent first");
  expect(publishButton().disabled).toBe(true);
});

const nestedConflict = (count: number) =>
  new CmsError(409, {
    message: "Unpublish or move the nested documents first",
    code: "NESTED",
    references: Array.from({ length: count }, (_, i) => ({ collection: "talks", id: `n${i}` })),
  });

it("names the published nested documents that keep it from an unpublish, and leads to them", async () => {
  german({ t1: { en: "live", de: "live" } });
  vi.spyOn(client, "unpublish").mockRejectedValue(nestedConflict(2));
  await mount("/content/collections/talks/t1");

  q("doc-publish-options")!.click();
  await settle();
  q("doc-unpublish")!.click();
  await settle();
  q("doc-unpublish-confirm")!.click();
  await settle();

  expect(pendingConfirm.value!.question).toContain("2 nested documents are still published");
  pendingConfirm.value!.answer(true);
  await settle();
  expect(router.currentRoute.value.path).toBe("/content/collections/talks");
  expect(router.currentRoute.value.query).toEqual({ parent: "t1" });
});

it("keeps the document open when the editor stays, after a refused discard", async () => {
  german({ t1: { en: "live", de: "draft" } });
  vi.stubGlobal("confirm", () => true);
  vi.spyOn(client, "discard").mockRejectedValue(nestedConflict(1));
  await mount("/content/collections/talks/t1");

  q("doc-discard")!.click();
  await settle();

  expect(pendingConfirm.value!.question).toContain("1 nested document still has a version");
  pendingConfirm.value!.answer(false);
  await settle();
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t1");
  expect(q("doc-publish")).not.toBeNull();
});

const openActions = async () => {
  q("doc-actions")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  q("doc-actions")!.click();
  await settle();
};
const inTable = { path: "/content/collections/talks", query: { sort: "title" } };

it("offers the parent, the nested items and a new one in the document's menu on a phone", async () => {
  onPhone();
  withParents({ t1: "t0" });
  await mount("/content/collections/talks/t1?parent=t0");
  await openActions();

  expect(q("doc-open-parent")).not.toBeNull();
  expect(q("doc-view-nested")).not.toBeNull();
  expect(q("doc-add-nested")).not.toBeNull();
});

it("offers only a new nested item for a top level document without any", async () => {
  await mount("/content/collections/talks/t2");
  await openActions();

  expect(q("doc-nesting")).not.toBeNull();
  expect(q("doc-open-parent")).toBeNull();
  expect(q("doc-view-nested")).toBeNull();
  expect(q("doc-add-nested")).not.toBeNull();
});

it("offers only the parent for a new document", async () => {
  await mount("/content/collections/talks/new?parent=t1");
  await openActions();

  expect(q("doc-open-parent")).not.toBeNull();
  expect(q("doc-view-nested")).toBeNull();
  expect(q("doc-add-nested")).toBeNull();
});

it.each([
  [2, false],
  [3, true],
])("offers a new nested item on level 2 of %i: %s", async (maxDepth, offered) => {
  schema.value.collections!.talks!.nested!.maxDepth = maxDepth;
  withParents({ t2: "t1" });
  await mount("/content/collections/talks/t2");
  await openActions();

  expect(q("doc-open-parent")).not.toBeNull();
  expect(q("doc-add-nested") !== null).toBe(offered);
});

it("shows the parents in the breadcrumb of the table, each opening its document", async () => {
  withParents({ t3: "t2", t2: "t1" });
  await mount("/content/collections/talks/t3?sort=title&ref=talks:t4", {}, inTable);

  expect(q("doc-breadcrumb")!.textContent).toMatch(/talks.*t1.*t2.*t3/);
  q("doc-breadcrumb-t1")!.click();
  await settle();
  expect(router.currentRoute.value.fullPath).toBe("/content/collections/talks/t1?sort=title");
});

it("shows the parent of a new document in the breadcrumb of the table", async () => {
  await mount("/content/collections/talks/new?parent=t1", {}, inTable);

  expect(q("doc-breadcrumb-t1")).not.toBeNull();
});

it("shows no nesting in the menu of a collection that is not nested, or when nothing applies", async () => {
  schema.value.collections!.talks!.access = { create: false } as never;
  await mount("/content/collections/talks/t2");
  await openActions();
  expect(q("doc-nesting")).toBeNull();

  app!.unmount();
  document.body.innerHTML = "";
  Object.assign(schema.value.collections!.talks!, { access: undefined, nested: undefined });
  await mount("/content/collections/talks/t2");
  await openActions();
  expect(q("doc-nesting")).toBeNull();
});

it.each([
  ["doc-open-parent", "/content/collections/talks/t0?parent=t0"],
  ["doc-view-nested", "/content/collections/talks?parent=t1"],
  ["doc-add-nested", "/content/collections/talks/new?parent=t1"],
])("leads from %s to %s", async (entry, to) => {
  onPhone();
  withParents({ t1: "t0" });
  await mount("/content/collections/talks/t1?parent=t0&ref=talks:t3");
  await openActions();

  q(entry)!.click();
  await settle();

  expect(router.currentRoute.value.fullPath).toBe(to);
});

it("filters the table by the parent to show the nested items", async () => {
  await mount("/content/collections/talks/t1?sort=title&q=Vue&ref=talks:t3", {}, inTable);

  q("nested-notice")!.click();
  await settle();

  expect(router.currentRoute.value.path).toBe("/content/collections/talks");
  expect(router.currentRoute.value.query).toEqual({ sort: "title", f: ["parent:in:t1"] });
});

it("adds a nested item from the table, and leaves its parent out of the way back", async () => {
  vi.spyOn(client, "create").mockResolvedValue({ id: "t9", title: "Neu" } as never);
  await mount("/content/collections/talks/t1?sort=title", {}, inTable);
  await openActions();
  q("doc-add-nested")!.click();
  await settle();
  expect(router.currentRoute.value.fullPath).toBe(
    "/content/collections/talks/new?sort=title&parent=t1",
  );

  app!.unmount();
  document.body.innerHTML = "";
  await mount("/content/collections/talks/new?sort=title&parent=t1", {}, inTable);
  pressSave();
  await settle();
  expect(router.currentRoute.value.fullPath).toBe("/content/collections/talks/t9?sort=title");
});

const pick = async (testid: string) => {
  q(testid)!.click();
  await settle();
};

it.each([
  ["a translation", { en: "live", de: "live" }, "doc-remove-translation", "removeLocale"],
  ["every draft", { en: "draft", de: "draft" }, "doc-discard-all", "discard"],
] as const)(
  "names the nested documents that keep %s from being removed, and leads to them",
  async (_, states, entry, method) => {
    german({ t1: states });
    const refused = vi.spyOn(client, method).mockRejectedValue(nestedConflict(2));
    await mount("/content/collections/talks/t1");
    await openActions();

    await pick(entry);
    await pick("doc-action-confirm");

    expect(refused).toHaveBeenCalledOnce();
    expect(pendingConfirm.value!.question).toContain("2 nested documents still have a version");
    pendingConfirm.value!.answer(true);
    await settle();
    expect(router.currentRoute.value.fullPath).toBe("/content/collections/talks?parent=t1");
  },
);

it("shows another error of a removal as it is, without a question about nested documents", async () => {
  german({ t1: { en: "live", de: "live" } });
  const failure = new CmsError(500, { message: "Database is locked" });
  vi.spyOn(client, "removeLocale").mockRejectedValue(failure);
  await mount("/content/collections/talks/t1");
  await openActions();

  await pick("doc-remove-translation");
  await pick("doc-action-confirm");

  expect(pendingConfirm.value).toBeUndefined();
  expect(document.body.textContent).toContain("Database is locked");
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t1");
});

// `t2` on the server. A list next to the open document writes it.
function openStored() {
  schema.value.collections!.talks!.drafts = true;
  const server: Record<string, unknown> = { id: "t2", title: "Two", parent: "t1", updatedAt: "1" };
  vi.mocked(client.findById).mockImplementation((async (_: string, id: string) =>
    id === "t2" ? { ...server } : { id, title: id }) as never);
  const save = vi.spyOn(client, "updateDraft").mockImplementation((async (
    _: string,
    __: string,
    data: object,
  ) => {
    Object.assign(server, data, { updatedAt: String(Number(server.updatedAt) + 1) });
    return { ...server };
  }) as never);
  return { server, save };
}
const typeTitle = (value: string) => {
  const input = [...document.querySelectorAll<HTMLInputElement>("form input")].find((i) =>
    i.value.startsWith("Two"),
  )!;
  input.value = value;
  input.dispatchEvent(new Event("input"));
};
const isInert = () => document.querySelector("form")!.hasAttribute("inert");

it("saves pending edits before a list moves the open document, and keeps the new parent after it", async () => {
  const { server, save } = openStored();
  await mount("/content/collections/talks/t2?parent=t1");
  typeTitle("Two edited");
  await new Promise((r) => setTimeout(r));

  const form = await holdDoc("talks", "t2");
  expect(form.saved).toBe(true);
  expect(server.title).toBe("Two edited");
  await settle();
  expect(isInert()).toBe(true);

  Object.assign(server, { parent: "t3", updatedAt: "9" });
  await form.release(true);
  await settle();
  expect(isInert()).toBe(false);
  expect(router.currentRoute.value.query).toEqual({ parent: "t3" });
  // The list says where the document went.
  expect(toast).not.toHaveBeenCalled();

  typeTitle("Two again");
  await new Promise((r) => setTimeout(r));
  await (await holdDoc("talks", "t2")).release(false);
  expect(save).toHaveBeenLastCalledWith(
    "talks",
    "t2",
    expect.objectContaining({ title: "Two again", parent: "t3" }),
    expect.objectContaining({ updatedAt: "9" }),
  );
  expect(client.unlock).not.toHaveBeenCalled();
});

it("tells a list that the open document has an edit that does not save, and keeps the edit", async () => {
  const { save } = openStored();
  save.mockRejectedValue(new Error("Offline"));
  await mount("/content/collections/talks/t2?parent=t1");
  typeTitle("Two edited");
  await new Promise((r) => setTimeout(r));

  const form = await holdDoc("talks", "t2");
  await form.release(false);
  await settle();

  expect(form.saved).toBe(false);
  expect(isInert()).toBe(false);
  expect([...document.querySelectorAll("input")].map((i) => i.value)).toContain("Two edited");
});

it("tells a list about unsaved edits in a collection without drafts, and saves nothing", async () => {
  openStored();
  schema.value.collections!.talks!.drafts = false;
  const update = vi.spyOn(client, "update");
  await mount("/content/collections/talks/t2?parent=t1");
  const clean = await holdDoc("talks", "t2");
  await clean.release(false);
  expect(clean.saved).toBe(true);

  typeTitle("Two edited");
  await new Promise((r) => setTimeout(r));
  const form = await holdDoc("talks", "t2");
  await form.release(false);

  expect(form.saved).toBe(false);
  expect(update).not.toHaveBeenCalled();
});

const events = () => {
  const saved = vi.fn();
  const deleted = vi.fn();
  return { saved, deleted, props: { onSaved: saved, onDeleted: deleted } };
};
const titleInput = () => q("text-input") as HTMLInputElement;
const typeText = async (value: string) => {
  titleInput().value = value;
  titleInput().dispatchEvent(new Event("input", { bubbles: true }));
  await new Promise((r) => setTimeout(r));
};
const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? "";
const callOrder = (method: unknown) => vi.mocked(method as () => void).mock.invocationCallOrder;
const linkedConflict = () =>
  new CmsError(409, {
    message: "Other content links here",
    code: "LINKED_CONTENT",
    references: [{ collection: "talks", id: "t3" }],
  } as never);

it("copies another language into the active one, after the pending edit is saved", async () => {
  german({ t3: { en: "live", de: "live" } });
  const updateDraft = vi.spyOn(client, "updateDraft").mockResolvedValue({ id: "t3" } as never);
  const copyLocale = vi.spyOn(client, "copyLocale").mockResolvedValue({} as never);
  const { saved, props } = events();
  await mount("/content/collections/talks/t3", props);
  await typeText("Pending");

  await openActions();
  await pick("doc-copy-from");
  await pick("doc-copy-from-en");
  expect(copyLocale).not.toHaveBeenCalled();
  await pick("doc-action-confirm");

  expect(copyLocale).toHaveBeenCalledExactlyOnceWith("talks", "t3", { from: "en", to: "de" });
  expect(updateDraft).toHaveBeenCalledOnce();
  expect(callOrder(updateDraft)[0]).toBeLessThan(callOrder(copyLocale)[0]!);
  expect(titleInput().value).toBe("t3 de");
  expect(saved).toHaveBeenCalledTimes(2);
  expect(reloadList).toHaveBeenCalledTimes(2);
});

it("copies the active language to another one, and knows its new draft", async () => {
  const states: Record<string, States> = { t3: { en: "live", de: "live" } };
  german(states);
  const copyLocale = vi.spyOn(client, "copyLocale").mockImplementation((async () => {
    states.t3!.en = "draft";
  }) as never);
  await mount("/content/collections/talks/t3");
  await openActions();
  expect(q("doc-discard-all")).toBeNull();

  await pick("doc-copy-to");
  await pick("doc-copy-to-en");
  await pick("doc-action-confirm");

  expect(copyLocale).toHaveBeenCalledExactlyOnceWith("talks", "t3", { from: "de", to: "en" });
  expect(titleInput().value).toBe("t3 de");
  await openActions();
  expect(q("doc-discard-all")).not.toBeNull();
});

it("removes the active translation and goes to the default language", async () => {
  const states: Record<string, States> = { t3: { en: "live", de: "live" } };
  german(states);
  const removeLocale = vi.spyOn(client, "removeLocale").mockImplementation((async () => {
    delete states.t3!.de;
  }) as never);
  const { saved, props } = events();
  await mount("/content/collections/talks/t3", props);

  await openActions();
  await pick("doc-remove-translation");
  await pick("doc-action-confirm");

  expect(removeLocale).toHaveBeenCalledExactlyOnceWith("talks", "t3", "de");
  expect(useLocale().locale.value).toBe("en");
  expect(titleInput().value).toBe("t3 en");
  expect(saved).toHaveBeenCalledOnce();
  expect(reloadList).toHaveBeenCalledOnce();
});

it("keeps the translation without an error when the editor stays with its nested documents", async () => {
  german({ t1: { en: "live", de: "live" } });
  vi.spyOn(client, "removeLocale").mockRejectedValue(nestedConflict(1));
  const { saved, props } = events();
  await mount("/content/collections/talks/t1", props);

  await openActions();
  await pick("doc-remove-translation");
  await pick("doc-action-confirm");
  pendingConfirm.value!.answer(false);
  await settle();

  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t1");
  expect(titleInput().value).toBe("t1 de");
  expect(alertText()).toBe("");
  expect(saved).not.toHaveBeenCalled();
});

// `t3` with a list, so its languages can share one structure.
function withStructure(synced: boolean) {
  german({ t3: { en: "live", de: "live" } });
  Object.assign(schema.value.collections!.talks!.fields, {
    links: { type: "array", fields: { label: { type: "text" } } },
  });
  const server = { title: "Stored", syncStructure: synced };
  vi.mocked(client.findById).mockImplementation((async (_: string, id: string) => ({
    id,
    publishedAt: "2026-12-01T10:00:00.000Z",
    hasDraft: false,
    locales: ["en", "de"],
    ...server,
  })) as never);
  const setStructure = vi.spyOn(client, "setSyncStructure").mockImplementation((async (
    _: string,
    __: string,
    sync: boolean,
    { dryRun }: { dryRun?: boolean },
  ) => {
    if (!dryRun) Object.assign(server, { title: "Switched", syncStructure: sync });
    return { en: { removed: 2, added: 1 } };
  }) as never);
  return setStructure;
}

it("separates the structure of the languages at once, and loads the document again", async () => {
  const setStructure = withStructure(true);
  const { saved, props } = events();
  await mount("/content/collections/talks/t3", props);

  await openActions();
  await pick("doc-structure");
  await pick("doc-structure-separate");

  expect(setStructure).toHaveBeenCalledExactlyOnceWith(
    "talks",
    "t3",
    false,
    expect.objectContaining({ locale: "de", dryRun: false }),
  );
  expect(titleInput().value).toBe("Switched");
  expect(saved).toHaveBeenCalledOnce();
});

it("shows what one structure changes in other languages before it switches", async () => {
  const setStructure = withStructure(false);
  await mount("/content/collections/talks/t3");

  await openActions();
  await pick("doc-structure");
  await pick("doc-structure-same");
  expect(setStructure.mock.calls).toMatchObject([
    ["talks", "t3", true, { locale: "de", dryRun: true }],
  ]);
  expect(document.body.textContent).toContain("English");
  expect(titleInput().value).toBe("Stored");

  await pick("doc-action-confirm");
  expect(setStructure).toHaveBeenLastCalledWith(
    "talks",
    "t3",
    true,
    expect.objectContaining({ locale: "de", dryRun: false }),
  );
  expect(titleInput().value).toBe("Switched");
});

it("discards the changes of every language and shows what is left", async () => {
  const states: Record<string, States> = { t3: { en: "draft", de: "draft" } };
  german(states);
  const discard = vi.spyOn(client, "discard").mockImplementation((async () => {
    states.t3 = { en: "live", de: "live" };
    return { id: "t3" };
  }) as never);
  const { saved, deleted, props } = events();
  await mount("/content/collections/talks/t3", props);

  await openActions();
  await pick("doc-discard-all");
  await pick("doc-action-confirm");

  expect(discard).toHaveBeenCalledExactlyOnceWith(
    "talks",
    "t3",
    expect.objectContaining({ all: true }),
  );
  expect(titleInput().value).toBe("t3 de");
  expect(q("doc-discard")).toBeNull();
  expect(deleted).not.toHaveBeenCalled();
  expect(saved).toHaveBeenCalledOnce();
});

it("tells that the document is gone when no language of it was ever published", async () => {
  german({ t3: { en: "draft", de: "draft" } });
  vi.spyOn(client, "discard").mockResolvedValue(null as never);
  const { deleted, props } = events();
  await mount("/content/collections/talks/t3", props);

  await openActions();
  await pick("doc-discard-all");
  await pick("doc-action-confirm");

  expect(deleted).toHaveBeenCalledOnce();
  expect(reloadList).toHaveBeenCalledOnce();
});

it("tells the lists and the preview about a document that is gone without its old content", async () => {
  german({ t3: { en: "draft", de: "draft" } });
  vi.spyOn(client, "discard").mockResolvedValue(null as never);
  const { saved, deleted, props } = events();
  await mount("/content/collections/talks/t3", props);

  await openActions();
  await pick("doc-discard-all");
  await pick("doc-action-confirm");

  expect(saved).toHaveBeenCalledExactlyOnceWith();
  expect(callOrder(saved)[0]).toBeLessThan(callOrder(deleted)[0]!);
});

it("asks before discarding every language breaks links, and a no leaves everything as it is", async () => {
  german({ t3: { en: "draft", de: "draft" } });
  const discard = vi.spyOn(client, "discard").mockRejectedValue(linkedConflict());
  const { saved, deleted, props } = events();
  await mount("/content/collections/talks/t3", props);
  await openActions();
  await pick("doc-discard-all");
  await pick("doc-action-confirm");

  expect(linkedDeletion.value!.references).toMatchObject([{ id: "t3" }]);
  linkedDeletion.value!.finish(false);
  await settle();
  expect(discard).toHaveBeenCalledOnce();
  expect(titleInput().value).toBe("t3 de");
  expect(alertText()).toBe("");
  expect(saved).not.toHaveBeenCalled();
  expect(deleted).not.toHaveBeenCalled();
  expect(reloadList).not.toHaveBeenCalled();

  discard.mockRejectedValueOnce(linkedConflict()).mockResolvedValueOnce(null as never);
  await openActions();
  await pick("doc-discard-all");
  await pick("doc-action-confirm");
  linkedDeletion.value!.finish(true);
  await settle();
  expect(discard).toHaveBeenLastCalledWith(
    "talks",
    "t3",
    expect.objectContaining({ all: true, allowBrokenLinks: true }),
  );
  expect(deleted).toHaveBeenCalledOnce();
});

const LIVE = "2026-12-01T10:00:00.000Z";

// `t2` with drafts on the top level. Each write gives it a new `updatedAt`: `w1`, `w2` and so on.
function serveDraft(patch: Record<string, unknown> = {}) {
  schema.value.collections!.talks!.drafts = true;
  const server: Record<string, unknown> = {
    id: "t2",
    title: "Two",
    parent: null,
    updatedAt: "v1",
    publishedAt: LIVE,
    hasDraft: true,
    ...patch,
  };
  let writes = 0;
  const write = (change: object) => {
    Object.assign(server, change, { updatedAt: `w${++writes}` });
    return { ...server };
  };
  vi.mocked(client.findById).mockImplementation((async () => ({ ...server })) as never);
  vi.spyOn(client, "updateDraft").mockImplementation((async (_: string, __: string, data: object) =>
    write({ ...data, hasDraft: true })) as never);
  vi.spyOn(client, "publish").mockImplementation((async () =>
    write({ publishedAt: LIVE, hasDraft: false })) as never);
  vi.spyOn(client, "unpublish").mockImplementation((async () =>
    write({ publishedAt: null, hasDraft: true })) as never);
  return { server, write };
}

it("publishes after the pending edit is saved, on the version of that save", async () => {
  serveDraft();
  const { saved, props } = events();
  await mount("/content/collections/talks/t2", props);

  await typeText("New title");
  await pick("doc-publish");

  expect(client.updateDraft).toHaveBeenCalledExactlyOnceWith(
    "talks",
    "t2",
    expect.objectContaining({ title: "New title" }),
    expect.objectContaining({ updatedAt: "v1" }),
  );
  expect(client.publish).toHaveBeenCalledExactlyOnceWith(
    "talks",
    "t2",
    expect.objectContaining({ updatedAt: "w1" }),
  );
  expect(q("doc-discard")).toBeNull();
  expect(saved).toHaveBeenCalledTimes(2);
  expect(reloadList).toHaveBeenCalledTimes(2);
});

it("unpublishes after a confirmation, and offers it no longer", async () => {
  serveDraft();
  const { saved, props } = events();
  await mount("/content/collections/talks/t2", props);

  await pick("doc-publish-options");
  await pick("doc-unpublish");
  expect(client.unpublish).not.toHaveBeenCalled();
  await pick("doc-unpublish-confirm");

  expect(client.unpublish).toHaveBeenCalledExactlyOnceWith(
    "talks",
    "t2",
    expect.objectContaining({ updatedAt: "v1" }),
  );
  expect(q("doc-publish-options")).toBeNull();
  expect(saved).toHaveBeenCalledOnce();
  expect(reloadList).toHaveBeenCalledOnce();
});

it("discards a draft and shows the published version", async () => {
  const { write } = serveDraft();
  vi.stubGlobal("confirm", () => true);
  vi.spyOn(client, "discard").mockImplementation((async () =>
    write({ title: "Live", hasDraft: false })) as never);
  const { saved, deleted, props } = events();
  await mount("/content/collections/talks/t2", props);

  await pick("doc-discard");

  expect(titleInput().value).toBe("Live");
  expect(q("doc-discard")).toBeNull();
  expect(saved).toHaveBeenCalledOnce();
  expect(deleted).not.toHaveBeenCalled();
});

it("tells that the document is gone after the discard of one that was never published", async () => {
  serveDraft({ publishedAt: null });
  vi.stubGlobal("confirm", () => true);
  vi.spyOn(client, "discard").mockResolvedValue(null as never);
  const { deleted, props } = events();
  await mount("/content/collections/talks/t2", props);

  await pick("doc-discard");

  expect(deleted).toHaveBeenCalledOnce();
  expect(reloadList).toHaveBeenCalledOnce();
});

const serveVersions = () => {
  vi.spyOn(client, "versions").mockResolvedValue([
    { id: "ver2", status: "published", updatedAt: LIVE },
    { id: "ver1", status: "published", updatedAt: LIVE },
  ] as never);
  vi.spyOn(client, "version").mockImplementation((async (_: string, __: string, id: string) => ({
    id,
    status: "published",
    updatedAt: LIVE,
    data: { title: `Data of ${id}` },
  })) as never);
};

it("restores a version after the pending edit is saved, and shows the restored one", async () => {
  const { write } = serveDraft();
  serveVersions();
  const restore = vi
    .spyOn(client, "restoreVersion")
    .mockImplementation((async () => write({ title: "Restored" })) as never);
  const { saved, props } = events();
  await mount("/content/collections/talks/t2", props);
  await typeText("Pending");

  await openActions();
  await pick("doc-history");
  expect(client.updateDraft).toHaveBeenCalledOnce();
  expect(q("doc-publish")).toBeNull();
  await pick("version-ver1");
  expect(titleInput().value).toBe("Data of ver1");
  await pick("version-restore");

  expect(restore).toHaveBeenCalledExactlyOnceWith("talks", "t2", "ver1");
  expect(titleInput().value).toBe("Restored");
  expect(q("doc-publish")).not.toBeNull();
  expect(saved).toHaveBeenCalledTimes(2);
  expect(reloadList).toHaveBeenCalledTimes(2);
});

it("opens the history only when the pending edit is saved", async () => {
  const { write } = serveDraft();
  serveVersions();
  let finish: () => void = () => {};
  vi.mocked(client.updateDraft).mockImplementation(
    ((_: string, __: string, data: object) =>
      new Promise((resolve) => (finish = () => resolve(write(data))))) as never,
  );
  await mount("/content/collections/talks/t2");
  await typeText("Pending");

  await openActions();
  await pick("doc-history");
  expect(client.versions).not.toHaveBeenCalled();

  finish();
  await settle();
  expect(client.versions).toHaveBeenCalledOnce();
  expect(q("version-ver1")).not.toBeNull();
});

it("lists the versions of the active language, and closes the history on a switch", async () => {
  german({ t3: { en: "live", de: "live" } });
  serveVersions();
  await mount("/content/collections/talks/t3");

  await openActions();
  await pick("doc-history");
  expect(client.versions).toHaveBeenCalledExactlyOnceWith(
    "talks",
    "t3",
    expect.objectContaining({ locale: "de" }),
  );
  expect(q("version-ver1")).not.toBeNull();

  useLocale().locale.value = "en";
  await settle();
  expect(q("version-ver1")).toBeNull();
  expect(titleInput().value).toBe("t3 en");
});

it("duplicates the document with its pending edit, and opens the copy", async () => {
  serveDraft();
  const duplicate = vi.spyOn(client, "duplicate").mockResolvedValue({ id: "t9" } as never);
  await mount("/content/collections/talks/t2");
  await typeText("Pending");

  await openActions();
  await pick("doc-duplicate");

  expect(duplicate).toHaveBeenCalledExactlyOnceWith("talks", "t2");
  expect(client.updateDraft).toHaveBeenCalledOnce();
  expect(callOrder(client.updateDraft)[0]).toBeLessThan(callOrder(duplicate)[0]!);
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t9");
});

it("shows why a duplicate failed, and stays on the document", async () => {
  serveDraft();
  vi.spyOn(client, "duplicate").mockRejectedValue(new Error("Slug is taken"));
  await mount("/content/collections/talks/t2");

  await openActions();
  await pick("doc-duplicate");

  expect(alertText()).toContain("Slug is taken");
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t2");
  expect(reloadList).not.toHaveBeenCalled();
});

// A publish of `t2` that waits for its time.
function serveSchedule(runAt = "2999-01-01T10:00:00.000Z") {
  Object.assign(schema.value.collections!.talks!, { schedule: true });
  let jobs = [{ id: "job1", task: "tenon:publish", runAt, locale: null }];
  vi.spyOn(client.jobs, "list").mockImplementation((async () => [...jobs]) as never);
  const cancel = vi.spyOn(client.jobs, "cancel").mockImplementation(async () => {
    jobs = [];
  });
  return { cancel, finish: () => (jobs = []) };
}

it("locks the fields while a publish is scheduled, until the schedule is deleted", async () => {
  serveDraft();
  const { cancel } = serveSchedule();
  await mount("/content/collections/talks/t2");
  expect(q("scheduled-notice")).not.toBeNull();
  expect(q("doc-fields")!.hasAttribute("inert")).toBe(true);

  await pick("scheduled-open");
  await pick("schedule-delete");

  expect(cancel).toHaveBeenCalledExactlyOnceWith("job1");
  expect(q("scheduled-notice")).toBeNull();
  expect(q("doc-fields")!.hasAttribute("inert")).toBe(false);
  expect(reloadList).toHaveBeenCalledOnce();
});

it("publishes a scheduled document now and drops its schedule", async () => {
  serveDraft();
  const { cancel } = serveSchedule();
  await mount("/content/collections/talks/t2");

  await pick("scheduled-open");
  await pick("schedule-publish-now");

  expect(client.publish).toHaveBeenCalledOnce();
  expect(cancel).toHaveBeenCalledExactlyOnceWith("job1");
  expect(q("schedule-submit")).toBeNull();
  expect(q("scheduled-notice")).toBeNull();
});

it("tells the list about a publish even when its schedule stays", async () => {
  serveDraft();
  serveSchedule().cancel.mockRejectedValue(new Error("Job is running"));
  const { saved, props } = events();
  await mount("/content/collections/talks/t2", props);

  await pick("scheduled-open");
  await pick("schedule-publish-now");

  expect(alertText()).toContain("Job is running");
  expect(saved).toHaveBeenCalledOnce();
  expect(reloadList).toHaveBeenCalledOnce();
});

it("loads the document again when a schedule in the past ran at once", async () => {
  const { write } = serveDraft();
  const { finish } = serveSchedule("2020-01-01T10:00:00.000Z");
  vi.stubGlobal("confirm", () => true);
  const schedule = vi.spyOn(client, "schedule").mockResolvedValue({ id: "job2" } as never);
  vi.spyOn(client.jobs, "run").mockImplementation((async () => {
    finish();
    write({ title: "Published by the job", hasDraft: false });
    return { status: "done" };
  }) as never);
  await mount("/content/collections/talks/t2");

  await pick("scheduled-open");
  await pick("schedule-submit");

  expect(schedule).toHaveBeenCalledExactlyOnceWith(
    "talks",
    "t2",
    expect.objectContaining({ action: "publish", at: "2020-01-01T10:00:00.000Z" }),
  );
  expect(titleInput().value).toBe("Published by the job");
  expect(reloadList).toHaveBeenCalledOnce();
});

it("is inert while someone else edits, and loads their version after a takeover", async () => {
  const { server } = serveDraft();
  vi.mocked(client.lock).mockResolvedValue({ mine: false, user: { name: "Ada" } } as never);
  await mount("/content/collections/talks/t2");
  expect(q("lock-notice")!.textContent).toContain("Ada");
  expect(isInert()).toBe(true);

  Object.assign(server, { title: "Written by Ada", updatedAt: "v2" });
  vi.mocked(client.lock).mockResolvedValue({ mine: true } as never);
  await pick("lock-takeover");

  expect(client.lock).toHaveBeenLastCalledWith("talks", "t2", { takeover: true });
  expect(q("lock-notice")).toBeNull();
  expect(isInert()).toBe(false);
  expect(titleInput().value).toBe("Written by Ada");
});

// The talks have joined `sessions`. `secrets` are joined too, but the user MAY NOT read them.
function withJoins(sessions: Record<string, unknown>[]) {
  Object.assign(schema.value.collections!, {
    sessions: { titleField: "name", fields: { name: { type: "text" } } },
  });
  Object.assign(schema.value.collections!.talks!.fields, {
    sessions: { type: "join", collection: "sessions", on: "talk", label: "Sessions" },
    secrets: {
      type: "join",
      collection: "sessions",
      on: "talk",
      label: "Secrets",
      access: { read: false },
    },
  });
  vi.mocked(client.findById).mockImplementation((async (
    _: string,
    id: string,
    { populate }: { populate?: unknown } = {},
  ) => ({ id, title: id, ...(populate ? { sessions } : {}) })) as never);
}
const joinRequests = () =>
  vi.mocked(client.findById).mock.calls.filter(([, , options]) => (options as any)?.populate);

it("lists the joined documents the user may read, and opens one next to the document", async () => {
  withJoins([{ id: "s1", name: "Morning" }]);
  const open = vi.fn();
  await mount("/content/collections/talks/t2", { open });

  expect(joinRequests()).toMatchObject([["talks", "t2", { populate: { sessions: true } }]]);
  expect(joinRequests()[0]![2]).not.toHaveProperty("populate.secrets");
  expect(document.body.textContent).not.toContain("Secrets");
  expect(q("join-sessions-s1")!.textContent).toContain("Morning");
  await pick("join-sessions-s1");
  expect(open).toHaveBeenCalledExactlyOnceWith("sessions", "s1");
});

it("says that nothing is linked for an empty join", async () => {
  withJoins([]);
  await mount("/content/collections/talks/t2");

  expect(document.body.textContent).toContain("Nothing linked.");
});

it("opens the document and says why its joined documents did not load", async () => {
  withJoins([]);
  const answer = vi.mocked(client.findById).getMockImplementation()!;
  vi.mocked(client.findById).mockImplementation((async (...args: Parameters<typeof answer>) => {
    if ((args[2] as any)?.populate) throw new Error("Join is broken");
    return answer(...args);
  }) as never);
  await mount("/content/collections/talks/t2");

  expect(titleInput().value).toBe("t2");
  expect(document.body.textContent).toContain("Join is broken");
  expect(document.body.textContent).not.toContain("Nothing linked.");
});

it("keeps the joined documents on a save, without another request", async () => {
  withJoins([{ id: "s1", name: "Morning" }]);
  const update = vi
    .spyOn(client, "update")
    .mockResolvedValue({ id: "t2", title: "New title" } as never);
  await mount("/content/collections/talks/t2");

  await typeText("New title");
  pressSave();
  await settle();

  expect(update).toHaveBeenCalledOnce();
  expect(joinRequests()).toHaveLength(1);
  expect(q("join-sessions-s1")).not.toBeNull();
});

it("deletes the document after a confirmation", async () => {
  const remove = vi.spyOn(client, "delete").mockResolvedValue(undefined as never);
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  const { deleted, props } = events();
  await mount("/content/collections/talks/t2", props);

  await pick("doc-delete");
  expect(remove).not.toHaveBeenCalled();

  confirm.mockReturnValue(true);
  await pick("doc-delete");
  expect(remove).toHaveBeenCalledOnce();
  expect(deleted).toHaveBeenCalledOnce();
  expect(reloadList).toHaveBeenCalledOnce();
});

it("keeps a linked document without an error when the editor does not confirm", async () => {
  vi.spyOn(client, "delete").mockRejectedValue(linkedConflict());
  vi.stubGlobal("confirm", () => true);
  const { deleted, props } = events();
  await mount("/content/collections/talks/t2", props);

  await pick("doc-delete");
  linkedDeletion.value!.finish(false);
  await settle();

  expect(alertText()).toBe("");
  expect(deleted).not.toHaveBeenCalled();
  expect(q("doc-delete")).not.toBeNull();
});

// `talks` has no drafts: an edit saves on submit only, so a navigation can leave one behind.
const refuse = () => {
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  return confirm;
};

it("asks before a navigation closes a document without drafts that has an edit, and stays on a no", async () => {
  const confirm = refuse();
  await mount("/content/collections/talks/t2");
  await typeText("Edited");

  await router.push("/content/collections/talks/t1");

  expect(confirm).toHaveBeenCalledOnce();
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t2");
  expect(titleInput().value).toBe("Edited");
});

it("closes a document without drafts that has an edit on a yes", async () => {
  vi.stubGlobal("confirm", () => true);
  await mount("/content/collections/talks/t2");
  await typeText("Edited");

  await router.push("/content/collections/talks/t1");

  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t1");
});

it("asks nothing when a document without drafts closes without an edit or after its save", async () => {
  const confirm = refuse();
  vi.spyOn(client, "update").mockResolvedValue({ id: "t2", title: "Edited" } as never);
  await mount("/content/collections/talks/t2");
  await typeText("Edited");
  pressSave();
  await settle();

  await router.push("/content/collections/talks/t1");

  expect(confirm).not.toHaveBeenCalled();
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t1");
});

it("asks nothing when a navigation keeps the edited document open", async () => {
  const confirm = refuse();
  await mount("/content/collections/talks/t2");
  await typeText("Edited");

  await router.push({ query: { ref: "talks:t1" } });

  expect(confirm).not.toHaveBeenCalled();
  expect(router.currentRoute.value.query.ref).toBe("talks:t1");
  expect(titleInput().value).toBe("Edited");
});

it("asks before an edited reference pane without drafts closes, not while it stays open", async () => {
  const confirm = refuse();
  // The test route shows the document of its path, here as the reference pane of `?ref=`.
  await mount("/content/collections/talks/t2?ref=talks:t2", { closable: true });
  await typeText("Edited");

  await router.push({ query: { ref: "talks:t2", parent: "t1" } });
  expect(confirm).not.toHaveBeenCalled();

  await router.push({ query: {} });
  expect(confirm).toHaveBeenCalledOnce();
  expect(router.currentRoute.value.query.ref).toBe("talks:t2");
});

it("asks nothing when a document with drafts closes with an edit", async () => {
  const confirm = refuse();
  serveDraft();
  await mount("/content/collections/talks/t2");
  await typeText("Edited");

  await router.push("/content/collections/talks/t1");

  expect(confirm).not.toHaveBeenCalled();
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t1");
});

it("asks before a language switch drops the edit of a document without drafts", async () => {
  const confirm = refuse();
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  await mount("/content/collections/talks/t2");
  await typeText("Edited");

  await useLocale().select("de");

  expect(confirm).toHaveBeenCalledOnce();
  expect(useLocale().locale.value).toBe("en");
});

it("asks before a switch to the Published view drops the edit of a document without drafts", async () => {
  const confirm = refuse();
  const enter = vi.spyOn(client.preview, "enter").mockResolvedValue(undefined as never);
  const reload = vi.spyOn(location, "reload").mockImplementation(() => {});
  await mount("/content/collections/talks/t2");
  await typeText("Edited");

  await usePerspective().set("published");
  expect(confirm).toHaveBeenCalledOnce();
  expect(enter).not.toHaveBeenCalled();

  confirm.mockReturnValue(true);
  await usePerspective().set("published");
  expect(enter).toHaveBeenCalledExactlyOnceWith("published");
  expect(reload).toHaveBeenCalledOnce();
});

it("asks nothing when the first save of a new document without drafts moves to its id", async () => {
  const confirm = refuse();
  vi.spyOn(client, "create").mockResolvedValue({ id: "t9", title: "First" } as never);
  await mount("/content/collections/talks/new");
  await typeText("First");

  pressSave();
  await settle();

  expect(confirm).not.toHaveBeenCalled();
  expect(router.currentRoute.value.path).toBe("/content/collections/talks/t9");
});
