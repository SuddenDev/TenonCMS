// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { client, type Session } from "@/shared/api";
import { useAdminLocale } from "@/shared/i18n";
import { cleanup, loadViews, render } from "@/modules/auth/components/render";

beforeAll(loadViews);

beforeEach(() => {
  useAdminLocale().locale.value = "en";
  document.cookie = "tenon-preview=drafts";
  // The admin writes a chosen language to the user, so each test needs its own.
  const user = { id: "u1", name: "Ada", role: "admin", timezone: "Pacific/Kiritimati" };
  vi.spyOn(client, "getSession").mockResolvedValue({ user } as unknown as Session);
  vi.spyOn(client, "getSchema").mockResolvedValue({ collections: {}, globals: {} } as never);
  vi.spyOn(client, "request").mockResolvedValue({});
  vi.spyOn(client.apiKeys, "list").mockResolvedValue([
    {
      id: "k1",
      name: "Site",
      start: "tn_abc",
      enabled: true,
      permissions: {},
      creator: null,
      createdAt: "2026-10-01T12:00:00.000Z",
      lastUsedAt: "2026-10-05T12:00:00.000Z",
      expiresAt: "2099-03-01T12:00:00.000Z",
    } as never,
  ]);
});
afterEach(cleanup);

it("shows the days of a key in the user's time zone and language", async () => {
  const { root } = await render("/api-keys/k1");
  const shown = (id: string) => root.querySelector(`[data-testid=${id}]`)?.textContent;
  await vi.waitFor(() => expect(shown("api-key-created")).toBe("Oct 2, 2026"));
  expect(shown("api-key-last-used")).toBe("Oct 6, 2026");
  expect(shown("api-key-expires")).toBe("Mar 2, 2099");
  useAdminLocale().locale.value = "de";
  await vi.waitFor(() => expect(shown("api-key-expires")).toBe("02.03.2099"));
});

it("shows the day a key expires in the list in the user's time zone and language", async () => {
  const { root } = await render("/api-keys");
  const item = () => root.querySelector("[data-testid=api-key-item]")?.textContent;
  await vi.waitFor(() => expect(item()).toContain("Mar 2, 2099"));
  useAdminLocale().locale.value = "de";
  await vi.waitFor(() => expect(item()).toContain("02.03.2099"));
});
