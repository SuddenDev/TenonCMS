// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, ref, type App } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { client, schema } from "@/shared/api";
import { i18n } from "@/shared/i18n";
import { providePanes } from "@/shared";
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
});

async function mount() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/content/collections/:name/:id?", component: CollectionPaneList }],
  });
  await router.push("/content/collections/talks");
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
