// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, h, type App } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { i18n } from "@/shared/i18n";
import DocCrumbs from "./DocCrumbs.vue";

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

type Parents = InstanceType<typeof DocCrumbs>["$props"]["parents"];

async function mount(parents?: Parents) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:p(.*)*", component: { render: () => null } }],
  });
  await router.push("/");
  app = createApp({
    render: () =>
      h(DocCrumbs, {
        to: { path: "/content/collections/orders", query: { sort: "-size", f: ["size:gt:5"] } },
        collection: "Orders",
        title: "Order 7",
        parents,
      }),
  })
    .use(router)
    .use(i18n);
  app.mount(document.body.appendChild(document.createElement("div")));
}
const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const parents = (...ids: string[]) =>
  ids.map((id) => ({ id, title: `Order ${id}`, to: `/orders/${id}` }));

it("links the collection back to the table with its query and shows the title", async () => {
  await mount();

  const back = q("doc-breadcrumb-back")!;
  expect(back.textContent).toBe("Orders");
  expect(back.getAttribute("href")).toMatch(/^\/content\/collections\/orders\?sort=-size&f=/);
  expect(q("doc-breadcrumb")!.textContent).toContain("Order 7");
});

it("links every parent of a document while there are four crumbs or fewer", async () => {
  await mount(parents("a", "b"));

  expect(q("doc-breadcrumb-more")).toBeNull();
  expect(q("doc-breadcrumb-a")!.getAttribute("href")).toBe("/orders/a");
  expect(q("doc-breadcrumb-b")!.getAttribute("href")).toBe("/orders/b");
  expect(q("doc-breadcrumb")!.textContent).toMatch(/Orders.*Order a.*Order b.*Order 7/);
});

it("folds all but the direct parent into a menu with more than four crumbs", async () => {
  await mount(parents("a", "b", "c"));

  expect(q("doc-breadcrumb-c")).not.toBeNull();
  expect(q("doc-breadcrumb-a")).toBeNull();

  const more = q("doc-breadcrumb-more")!;
  more.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  more.click();
  await vi.waitFor(() => expect(q("doc-breadcrumb-a")).not.toBeNull());
  expect(q("doc-breadcrumb-a")!.getAttribute("href")).toBe("/orders/a");
  expect(q("doc-breadcrumb-b")!.getAttribute("href")).toBe("/orders/b");
});
