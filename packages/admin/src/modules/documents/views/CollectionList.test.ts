// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, type App } from "vue";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { schema } from "@/shared/api";
import { tableBackKey } from "@/modules/documents/context";
import CollectionList from "./CollectionList.vue";

// The mock factories are hoisted, so a stub imports what it needs when it is built.
const stub = vi.hoisted(() => async (id: string) => {
  const { defineComponent, h, inject } = await import("vue");
  const { changeViewKey, tableBackKey } = await import("@/modules/documents/context");
  return {
    default: defineComponent({
      render() {
        // The document pane reads the way back, like `DocPane`.
        const back = inject(tableBackKey, undefined);
        const change = inject(changeViewKey, undefined)?.value;
        return h(
          "div",
          { "data-testid": id, "data-back": JSON.stringify(back?.value ?? null) },
          change && [
            h("button", { "data-view": "pane", onClick: () => change("pane") }),
            h("button", { "data-view": "table", onClick: () => change("table") }),
          ],
        );
      },
    }),
  };
});
vi.mock("../levels/components/CollectionPaneList.vue", () => stub("pane-list"));
vi.mock("../table/components/CollectionTable.vue", () => stub("table"));
vi.mock("../table/components/CollectionDocument.vue", () => stub("document"));

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

const wide = (matches: boolean) =>
  vi.stubGlobal("matchMedia", () => ({
    matches,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));

beforeEach(() => {
  localStorage.clear();
  schema.value = {
    collections: {
      orders: { view: "table", fields: {} },
      notes: { view: "pane", fields: {} },
      plain: { fields: {} },
      free: { view: "default", fields: {} },
    },
  } as never;
});

let route: Router["currentRoute"];
async function mount(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/content/collections/:name/:id?", component: CollectionList }],
  });
  await router.push(path);
  route = router.currentRoute;
  app = createApp({ render: () => h("div", h(CollectionList)) }).use(router);
  app.mount(document.body.appendChild(document.createElement("div")));
}

const shown = () =>
  [...document.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid"));

it("shows the table of a collection with a table view", async () => {
  wide(true);
  await mount("/content/collections/orders");

  expect(shown()).toEqual(["table"]);
});

it("keeps the pane list for a pane view and for no view", async () => {
  wide(true);
  await mount("/content/collections/notes");
  expect(shown()).toEqual(["pane-list"]);

  app?.unmount();
  document.body.innerHTML = "";
  await mount("/content/collections/plain");
  expect(shown()).toEqual(["pane-list"]);
});

it("keeps the pane list of a table collection on a small screen", async () => {
  wide(false);
  await mount("/content/collections/orders");

  expect(shown()).toEqual(["pane-list"]);
});

it("shows the open document instead of the table, with the way back and the query", async () => {
  wide(true);
  await mount("/content/collections/orders/d1?sort=name&ref=pages%3A1");

  expect(shown()).toEqual(["document"]);
  expect(
    JSON.parse(document.querySelector("[data-testid=document]")!.getAttribute("data-back")!),
  ).toEqual({
    path: "/content/collections/orders",
    query: { sort: "name" },
  });
});

const change = async (view: "pane" | "table") => {
  document.querySelector<HTMLElement>(`[data-view="${view}"]`)!.click();
  await new Promise((r) => setTimeout(r));
};

it("starts the default view with panes and remembers the view the editor picks", async () => {
  wide(true);
  await mount("/content/collections/free");
  expect(shown()).toEqual(["pane-list"]);

  await change("table");
  expect(shown()).toEqual(["table"]);

  app?.unmount();
  document.body.innerHTML = "";
  await mount("/content/collections/free");
  expect(shown()).toEqual(["table"]);

  await change("pane");
  expect(shown()).toEqual(["pane-list"]);
});

it("closes the open document and level when the editor picks the table", async () => {
  wide(true);
  await mount("/content/collections/free/d1?parent=d0");

  await change("table");

  expect(shown()).toEqual(["table"]);
  expect(route.value.fullPath).toBe("/content/collections/free");
});

it("ignores a stored view in a collection with a fixed one", async () => {
  wide(true);
  localStorage.setItem("tenon-collection-view:notes", "table");
  await mount("/content/collections/notes");

  expect(shown()).toEqual(["pane-list"]);
  expect(document.querySelector("[data-view]")).toBeNull();
});

it("shows panes without a switch on a small screen", async () => {
  wide(false);
  localStorage.setItem("tenon-collection-view:free", "table");
  await mount("/content/collections/free");

  expect(shown()).toEqual(["pane-list"]);
  expect(document.querySelector("[data-view]")).toBeNull();
});
