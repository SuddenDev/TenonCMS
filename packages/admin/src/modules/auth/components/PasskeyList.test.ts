// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, type App } from "vue";
import { client } from "@/shared/api";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import { i18n } from "@/shared/i18n";
import PasskeyList from "./PasskeyList.vue";

let app: App | undefined;

beforeEach(() => {
  i18n.global.locale.value = "en";
  useTimeZone().preferred.value = "Pacific/Kiritimati";
  vi.spyOn(client, "request").mockResolvedValue([
    { id: "p1", name: "Laptop", createdAt: "2026-12-01T12:00:00.000Z" },
  ]);
});
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
  useTimeZone().preferred.value = null;
  vi.restoreAllMocks();
});

it("shows the day a passkey was added in the user's time zone and language", async () => {
  app = createApp(PasskeyList).use(i18n);
  app.mount(document.body.appendChild(document.createElement("div")));
  const row = () => document.querySelector("[data-testid=passkey-row]")?.textContent;
  await vi.waitFor(() => expect(row()).toContain("Dec 2, 2026"));
  i18n.global.locale.value = "de";
  await vi.waitFor(() => expect(row()).toContain("02.12.2026"));
});
