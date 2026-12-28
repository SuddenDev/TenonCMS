// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { createApp, type App } from "vue";
import { i18n } from "@/shared/i18n";
import { askConfirm } from "@/shared/composables/useAction";
import ActionConfirmDialog from "./ActionConfirmDialog.vue";

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
});

function mount() {
  app = createApp(ActionConfirmDialog).use(i18n);
  app.mount(document.body.appendChild(document.createElement("div")));
}

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === label,
  )!;

const settle = () => new Promise((r) => setTimeout(r, 50));

it("answers yes when the editor confirms", async () => {
  mount();
  const answer = askConfirm("Move", "Move it?");
  await settle();

  button("Move").click();

  expect(await answer).toBe(true);
});

it("answers no when the editor cancels", async () => {
  mount();
  const answer = askConfirm("Move", "Move it?");
  await settle();

  button("Cancel").click();

  expect(await answer).toBe(false);
});
