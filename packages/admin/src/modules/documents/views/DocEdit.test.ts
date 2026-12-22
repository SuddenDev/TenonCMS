// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, type App } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { i18n } from "@/shared/i18n";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import DocEdit from "./DocEdit.vue";

// The pane itself is not under test: a stub that renders the actions slot and emits `deleted` on demand.
vi.mock("@/modules/documents/components/DocPane.vue", () => ({
  default: defineComponent({
    props: ["name", "id", "open", "closable"],
    emits: ["deleted", "close"],
    setup(_, { slots, emit }) {
      return () =>
        h("div", [
          slots.actions?.({ stacked: false }),
          h("button", { "data-testid": "stub-delete", onClick: () => emit("deleted") }),
        ]);
    },
  }),
}));

let app: App | undefined;
let router: ReturnType<typeof createRouter>;

afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

async function mount(path: string) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/content/collections/:name", component: { render: () => null } },
      { path: "/content/collections/:name/:id", component: DocEdit },
    ],
  });
  await router.push(path);
  app = createApp(defineComponent(() => () => h(TooltipProvider, () => h(RouterView))))
    .use(i18n)
    .use(router);
  app.mount(document.body.appendChild(document.createElement("div")));
  await settle();
}

const settle = () => new Promise((r) => setTimeout(r, 20));
const click = async (testid: string) => {
  document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!.click();
  await settle();
};

it("closes the document to the list level it was opened from", async () => {
  await mount("/content/collections/talks/t2?parent=t1&ref=speakers:s1");
  await click("doc-close");
  expect(router.currentRoute.value.fullPath).toBe("/content/collections/talks?parent=t1");
});

it("closes the document to the all levels list it was opened from", async () => {
  await mount("/content/collections/talks/t2?parent=t1&levels=all");
  await click("doc-close");
  expect(router.currentRoute.value.query).toEqual({ parent: "t1", levels: "all" });
});

it("closes a deleted document to the list level it was opened from", async () => {
  await mount("/content/collections/talks/t2?parent=t1");
  await click("stub-delete");
  expect(router.currentRoute.value.fullPath).toBe("/content/collections/talks?parent=t1");
});

it("closes a top level document to the top level", async () => {
  await mount("/content/collections/talks/t1");
  await click("doc-close");
  expect(router.currentRoute.value.fullPath).toBe("/content/collections/talks");
});
