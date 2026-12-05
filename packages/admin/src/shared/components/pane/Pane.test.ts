// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { i18n } from "@/shared/i18n";
import { providePanes } from "@/shared/composables/usePanes";
import Pane from "./Pane.vue";

let app: App | undefined;

afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
  localStorage.clear();
});

function mount(props: Record<string, unknown> = {}) {
  app?.unmount();
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/", component: { render: () => null } }],
  });
  const View = defineComponent({
    setup() {
      const row = ref<HTMLElement>();
      providePanes(row);
      return () => h("div", { ref: row }, h(Pane, { title: "List", ...props }));
    },
  });
  app = createApp(View).use(i18n).use(router);
  app.mount(document.body.appendChild(document.createElement("div")));
  return document.querySelector("section")!;
}

function drag(by: number) {
  const handle = document.querySelector<HTMLElement>('[role="separator"]')!;
  handle.setPointerCapture = () => {};
  handle.dispatchEvent(new PointerEvent("pointerdown", { clientX: 0 }));
  handle.dispatchEvent(new PointerEvent("pointermove", { clientX: by }));
  handle.dispatchEvent(new PointerEvent("pointerup", { clientX: by }));
}

it("keeps a resized width for every pane with the same storage key", async () => {
  mount({ storageKey: "list" });
  drag(50);
  await nextTick();

  const next = mount({ storageKey: "list" });
  expect(next.style.width).toBe("350px");
  expect(mount({ storageKey: "other" }).style.width).toBe("300px");
});

it("goes back to its own width on a double click on the edge, for every pane with the key", async () => {
  const pane = mount({ storageKey: "list", width: 320 });
  drag(50);
  await nextTick();
  document.querySelector('[role="separator"]')!.dispatchEvent(new MouseEvent("dblclick"));
  await nextTick();

  expect(pane.style.width).toBe("320px");
  expect(mount({ storageKey: "list", width: 320 }).style.width).toBe("320px");
});

it("starts at its own width when the stored one is outside min and max", () => {
  localStorage.setItem("tenon-pane-width:list", "9999");

  expect(mount({ storageKey: "list", width: 320 }).style.width).toBe("320px");
});

it("stores no width without a storage key", async () => {
  mount();
  drag(50);
  await nextTick();

  expect(localStorage.length).toBe(0);
});
