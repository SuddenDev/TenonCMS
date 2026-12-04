// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { createApp, h, type App } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import DocCrumbs from "./DocCrumbs.vue";

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

it("links the collection back to the table with its query and shows the title", async () => {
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
      }),
  }).use(router);
  app.mount(document.body.appendChild(document.createElement("div")));

  const back = document.querySelector<HTMLAnchorElement>("[data-testid=doc-breadcrumb-back]")!;
  expect(back.textContent).toBe("Orders");
  expect(back.getAttribute("href")).toMatch(/^\/content\/collections\/orders\?sort=-size&f=/);
  expect(document.querySelector("[data-testid=doc-breadcrumb]")!.textContent).toContain("Order 7");
});
