// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, h, type App } from "vue";
import { client } from "@/shared/api";
import { i18n } from "@/shared/i18n";
import { provideLinks } from "@/modules/documents/fields/composables/useLinks";
import LinkSearch from "./LinkSearch.vue";

let app: App | undefined;
let root: HTMLElement;

afterEach(() => {
  app?.unmount();
  root?.remove();
  vi.restoreAllMocks();
});

it("asks for a file, not a link, when the file entry is picked", async () => {
  vi.spyOn(client.links, "search").mockResolvedValue([]);
  root = document.createElement("div");
  document.body.append(root);
  const onFile = vi.fn();
  const onSelect = vi.fn();
  app = createApp({
    setup() {
      provideLinks(
        () => ({}),
        () => ({}),
      );
      return () =>
        h(LinkSearch, { allows: { internal: true, external: true, file: true }, onFile, onSelect });
    },
  }).use(i18n);
  app.mount(root);

  const input = document.querySelector<HTMLInputElement>("[data-testid=link-search]")!;
  input.focus();
  input.value = "file";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await vi.waitFor(() =>
    expect(document.querySelector("[data-testid=link-search-file]")).not.toBeNull(),
  );
  document.querySelector<HTMLElement>("[data-testid=link-search-file]")!.click();

  await vi.waitFor(() => expect(onFile).toHaveBeenCalledOnce());
  expect(onSelect).not.toHaveBeenCalled();
});
