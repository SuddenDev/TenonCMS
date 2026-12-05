// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, h, type App } from "vue";
import type { IconName } from "../../../../core/src/admin/icons";
import Icon from "./Icon.vue";

let app: App | undefined;
let root: HTMLElement;

afterEach(() => {
  app?.unmount();
  root?.remove();
});

async function renderIcon(name: IconName) {
  root = document.createElement("div");
  document.body.append(root);
  app = createApp({ render: () => h(Icon, { name }) });
  app.mount(root);
  await vi.waitFor(() => expect(root.querySelector("svg")).not.toBeNull());
  return root.querySelector("svg")!;
}

it("renders an icon by its file name", async () => {
  const svg = await renderIcon("trash");
  expect(svg.classList).toContain("lucide-trash");
});

it("renders the question mark for an unknown name", async () => {
  // @ts-expect-error An unknown name MUST NOT type-check.
  const svg = await renderIcon("not-an-icon");
  expect(svg.classList).toContain("lucide-circle-question-mark");
});
