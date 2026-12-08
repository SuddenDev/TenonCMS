// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { createApp, type App } from "vue";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import AppRoot from "@/App.vue";
import { loadViews } from "@/modules/auth/components/render";
import { createAdminRouter } from "@/router";
import { client, CmsError } from "@/shared/api";
import { i18n } from "@/shared/i18n";

beforeAll(loadViews);

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
});

it("keeps the opened path for the sign-in when the session loads before the view", async () => {
  vi.spyOn(client, "getSession").mockResolvedValue(null);
  vi.spyOn(client, "getSchema").mockRejectedValue(new CmsError(401, {}));
  vi.spyOn(client, "request").mockRejectedValue(new CmsError(404, {}));
  history.replaceState(null, "", "/cms/users?role=editor");
  const router = createAdminRouter("/cms");
  let showView = () => {};
  const stop = router.beforeEach(() => new Promise<void>((resolve) => (showView = resolve)));

  app = createApp(AppRoot).use(router).use(createHead()).use(i18n);
  app.mount(document.createElement("div"));
  await vi.waitFor(() => expect(client.getSession).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve));
  stop();
  showView();

  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/login"));
  expect(router.currentRoute.value.query.redirect).toBe("/users?role=editor");
});
