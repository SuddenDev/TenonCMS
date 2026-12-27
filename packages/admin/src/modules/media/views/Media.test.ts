// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, type App } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { client, CmsError, schema } from "@/shared/api";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { i18n } from "@/shared/i18n";
import Media from "./Media.vue";

const photo = {
  id: "photo",
  filename: "photo.jpg",
  folder: "",
  mimeType: "image/jpeg",
  size: 2048,
  url: "/media/photo.jpg",
};

let app: App | undefined;

beforeEach(() => {
  schema.value = {
    media: { thumbnails: true },
    collections: { media: { fields: {} } },
    globals: { seo: { fields: {}, nav: { display: "settings" } }, footer: { fields: {} } },
  } as never;
  vi.spyOn(client, "find").mockResolvedValue([photo] as never);
  vi.spyOn(client, "findById").mockResolvedValue(photo as never);
  vi.spyOn(client.media, "folders").mockResolvedValue([]);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  schema.value = {};
  vi.restoreAllMocks();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;

async function mount(at: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/content/media", component: Media },
      { path: "/content/:rest(.*)", component: { render: () => null } },
    ],
  });
  await router.push(at);
  app = createApp({ render: () => h(TooltipProvider, () => h(RouterView)) })
    .use(i18n)
    .use(router)
    .use(createHead());
  app.mount(document.body.appendChild(document.createElement("div")));
  await settle();
}

async function click(el: HTMLElement) {
  el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  await settle();
}

it("shows why the previews could not be created when the list of images fails to load", async () => {
  await mount("/content/media");
  vi.mocked(client.find).mockRejectedValueOnce(new Error("Connection lost"));

  await click(q("media-page-menu"));
  await click(q("media-create-previews"));

  expect(q("media-previews-error")?.textContent).toBe("Connection lost");
});

it("links the globals that use a file to their own pages, in Settings when they sit there", async () => {
  vi.spyOn(client.media, "delete").mockRejectedValue(
    new CmsError(409, { references: [{ global: "seo" }, { global: "footer" }] }),
  );
  await mount("/content/media?file=photo");

  await click(q("media-file-delete"));
  await click(q("media-delete-confirm"));

  const links = q("media-file-references").querySelectorAll("a[href]");
  expect([...links].map((a) => a.getAttribute("href"))).toEqual([
    "/content/settings/globals/seo",
    "/content/globals/footer",
  ]);
});
