// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, type App } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { schema } from "@/shared/api";
import { tableBackKey } from "@/modules/documents/fields";
import CollectionList from "./CollectionList.vue";

// The mock factories are hoisted, so a stub imports what it needs when it is built.
const stub = vi.hoisted(() => async (id: string) => {
  const { defineComponent, h, inject } = await import("vue");
  const { tableBackKey } = await import("@/modules/documents/fields");
  return {
    default: defineComponent({
      render() {
        // The document pane reads the way back, like `DocPane`.
        const back = inject(tableBackKey, undefined);
        return h("div", { "data-testid": id, "data-back": JSON.stringify(back?.value ?? null) });
      },
    }),
  };
});
vi.mock("./CollectionPaneList.vue", () => stub("pane-list"));
vi.mock("./CollectionTable.vue", () => stub("table"));
vi.mock("./CollectionDocument.vue", () => stub("document"));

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
  schema.value = {
    collections: {
      orders: { view: "table", fields: {} },
      notes: { view: "pane", fields: {} },
      plain: { fields: {} },
    },
  } as never;
});

async function mount(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/content/collections/:name/:id?", component: CollectionList }],
  });
  await router.push(path);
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
