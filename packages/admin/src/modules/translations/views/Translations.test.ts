// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { client, type Session } from "@/shared/api";
import { useAdminLocale } from "@/shared/i18n";
import { usePerspective } from "@/shared/composables/usePerspective";
import { cleanup, fill, render, loadViews } from "@/modules/auth/components/render";

beforeAll(loadViews);

const text = (label: string) => ({ type: "text", label });
const texts = {
  localized: true,
  nav: { display: "none" },
  fields: {
    general: {
      type: "group",
      label: "General",
      fields: { search: text("Search field"), close: text("Close button") },
    },
    comments: { type: "group", label: "Comments", fields: { send: text("Send button") } },
  },
};
const structure = {
  nav: { display: "none" },
  drafts: false,
  fields: { pages: { type: "boolean", label: "Pages", default: true } },
};
const stored = () => ({
  defaults: {
    general: { search: { en: "Search", de: "Suche" }, close: { en: "Close" } },
    comments: { send: { en: "Send" } },
  },
  locales: {
    en: { data: { general: {}, comments: {} }, updatedAt: null, hasDraft: false },
    de: {
      data: { general: { search: "Finden" }, comments: {} },
      updatedAt: "2026-12-17T10:00:00.000Z",
      hasDraft: true,
    },
  },
});

function signIn({ withTexts = true, update = true } = {}) {
  const user = { id: "u1", name: "Ada", email: "ada@b.co", role: "editor", createdAt: "" };
  const access = { read: true, update };
  vi.spyOn(client, "getSession").mockResolvedValue({ user } as unknown as Session);
  vi.spyOn(client, "getSchema").mockResolvedValue({
    collections: { pages: { localized: true, fields: {} } },
    globals: {
      ...(withTexts && { translations: { ...texts, access } }),
      "tenon:structure": { ...structure, access },
    },
    localization: { locales: ["en", "de"], defaultLocale: "en", translations: withTexts },
    roles: [],
    email: false,
  } as never);
  vi.spyOn(client.preview, "enter").mockResolvedValue();
  vi.spyOn(client, "getStoredTranslations").mockResolvedValue(stored() as never);
  vi.spyOn(client, "getGlobal").mockResolvedValue({ pages: false } as never);
  vi.spyOn(client, "lockGlobal").mockResolvedValue({ mine: true } as never);
  vi.spyOn(client, "unlockGlobal").mockResolvedValue();
  return vi.spyOn(client, "setGlobalDraft").mockResolvedValue({ updatedAt: "now" } as never);
}

const testid = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const rows = () =>
  [...document.querySelectorAll("[data-testid^=translations-row-]")].map((r) =>
    r.getAttribute("data-testid")!.slice("translations-row-".length),
  );

beforeEach(() => {
  useAdminLocale().locale.value = "en";
  document.cookie = "tenon-preview=drafts";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("opens the first language to translate and counts its missing texts", async () => {
  signIn();
  const { router, root } = await render("/content/translations");
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/content/translations/de"));
  await vi.waitFor(() =>
    expect(rows()).toEqual(["general.search", "general.close", "comments.send"]),
  );
  expect(testid("translations-locale-de")?.textContent).toContain("2 missing");
  expect(testid("translations-locale-en")?.textContent).not.toContain("missing");
  expect(testid("translations-status")?.textContent).toContain("Changes in German");
  expect(root.querySelector('a[href="/cms/content/translations"]')).not.toBeNull();
});

it("shows the list of languages first on a phone", async () => {
  signIn();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const { router } = await render("/content/translations");
  await vi.waitFor(() =>
    expect(testid("translations-locale-de")?.textContent).toContain("2 missing"),
  );
  expect(router.currentRoute.value.path).toBe("/content/translations");
  expect(rows()).toEqual([]);
});

it("keeps a row in the Missing filter while its text is typed", async () => {
  const save = signIn();
  await render("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-filter-missing")).not.toBeNull());
  testid("translations-filter-missing")!.click();
  await vi.waitFor(() => expect(rows()).toEqual(["general.close", "comments.send"]));

  await fill(document.body, "[data-testid='translations-text-general.close']", "Schließen");

  expect(rows()).toEqual(["general.close", "comments.send"]);
  expect(testid("translations-locale-de")?.textContent).toContain("1 missing");
  await vi.waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      "translations",
      { general: { search: "Finden", close: "Schließen" }, comments: {} },
      { locale: "de", updatedAt: "2026-12-17T10:00:00.000Z" },
    ),
  );
  testid("translations-filter-all")!.click();
  await vi.waitFor(() => expect(rows()).toHaveLength(3));
});

it("counts the missing and the changed texts of the language while typing", async () => {
  signIn();
  await render("/content/translations/de");
  const count = (filter: string) => testid(`translations-filter-${filter}`)?.textContent?.trim();
  await vi.waitFor(() => expect(count("missing")).toMatch(/^Missing\s*2$/));
  expect(count("changed")).toMatch(/^Changed\s*1$/);

  await fill(document.body, "[data-testid='translations-text-general.close']", "Schließen");

  expect(count("missing")).toMatch(/^Missing\s*1$/);
  expect(count("changed")).toMatch(/^Changed\s*2$/);
});

it("copies the English text into a missing one", async () => {
  signIn();
  await render("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-copy-general.close")).not.toBeNull());
  const copy = testid("translations-copy-general.close")!;
  expect(copy.getAttribute("aria-label")).toBe("Copy from English");
  copy.click();
  await vi.waitFor(() =>
    expect(
      document.querySelector<HTMLTextAreaElement>("[data-testid='translations-text-general.close']")
        ?.value,
    ).toBe("Close"),
  );
  expect(testid("translations-reset-general.search")).not.toBeNull();
});

it("folds a group and every group", async () => {
  signIn();
  await render("/content/translations/de");
  await vi.waitFor(() => expect(rows()).toHaveLength(3));
  testid("translations-group-general")!.click();
  await vi.waitFor(() => expect(rows()).toEqual(["comments.send"]));
  testid("translations-toggle-all")!.click();
  await vi.waitFor(() => expect(rows()).toEqual([]));
  await fill(document.body, "[data-testid=translations-search]", "send");
  await vi.waitFor(() => expect(rows()).toEqual(["comments.send"]));
});

it("disables the languages without texts and opens Content structure", async () => {
  signIn({ withTexts: false });
  const { router } = await render("/content/translations");
  await vi.waitFor(() =>
    expect(router.currentRoute.value.path).toBe("/content/translations/structure"),
  );
  expect(testid("translations-locale-de")?.hasAttribute("disabled")).toBe(true);
  await vi.waitFor(() => expect(testid("structure-row-pages")).not.toBeNull());
  await router.push("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-empty")).not.toBeNull());
  expect(client.getStoredTranslations).not.toHaveBeenCalled();
});

it("shows the texts read-only to a user without the update rule", async () => {
  signIn({ update: false });
  await render("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-read-only")).not.toBeNull());
  expect(
    document.querySelector<HTMLTextAreaElement>("[data-testid='translations-text-general.close']")
      ?.readOnly,
  ).toBe(true);
  expect(testid("translations-publish")).toBeNull();
  expect(testid("translations-copy-general.close")).toBeNull();
  expect(client.lockGlobal).not.toHaveBeenCalled();
});

it("shows the texts read-only in the Published view", async () => {
  signIn();
  document.cookie = "tenon-preview=published";
  await render("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-read-only")).not.toBeNull());
  expect(testid("translations-publish")).toBeNull();
});

it("publishes every language at once", async () => {
  signIn();
  const publish = vi.spyOn(client, "publishGlobal").mockResolvedValue({} as never);
  await render("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-publish")).not.toBeNull());
  testid("translations-publish")!.click();
  await vi.waitFor(() => expect(publish).toHaveBeenCalledWith("translations", { all: true }));
});

it("keeps the lock while the language changes", async () => {
  signIn();
  const { router } = await render("/content/translations/de");
  await vi.waitFor(() => expect(client.lockGlobal).toHaveBeenCalledOnce());
  await router.push("/content/translations/en");
  await vi.waitFor(() => expect(testid("translations-text-general.close")).not.toBeNull());
  expect(client.unlockGlobal).not.toHaveBeenCalled();
  await router.push("/content/translations/structure");
  await vi.waitFor(() => expect(client.unlockGlobal).toHaveBeenCalledOnce());
});

it("asks before it leaves a language whose save failed", async () => {
  signIn().mockRejectedValue(new Error("offline"));
  const ask = vi.fn(() => false);
  vi.stubGlobal("confirm", ask);
  const { router } = await render("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-text-general.close")).not.toBeNull());
  await fill(document.body, "[data-testid='translations-text-general.close']", "Schließen");

  await router.push("/content/translations/en");

  expect(ask).toHaveBeenCalledOnce();
  expect(router.currentRoute.value.path).toBe("/content/translations/de");
  expect(testid("translations-status")?.textContent).toContain("offline");
  ask.mockReturnValue(true);
});

it("shows why the texts did not load", async () => {
  signIn();
  vi.spyOn(client, "getStoredTranslations").mockRejectedValue(new Error("offline"));
  await render("/content/translations/de");
  await vi.waitFor(() =>
    expect(testid("translations-load-error")?.textContent).toContain("offline"),
  );
});

it("saves a pending text before it switches to the Published view", async () => {
  const save = signIn();
  const reload = vi.spyOn(location, "reload").mockImplementation(() => {});
  await render("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-text-general.close")).not.toBeNull());
  await fill(document.body, "[data-testid='translations-text-general.close']", "Schließen");

  await usePerspective().set("published");

  expect(save).toHaveBeenCalledExactlyOnceWith(
    "translations",
    expect.objectContaining({ general: { search: "Finden", close: "Schließen" } }),
    expect.objectContaining({ locale: "de" }),
  );
  expect(reload).toHaveBeenCalledOnce();
  expect(save.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0]!);
});

it("asks before the Published view drops a text that does not save, and stays in the Drafts view on a no", async () => {
  signIn().mockRejectedValue(new Error("offline"));
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  const reload = vi.spyOn(location, "reload").mockImplementation(() => {});
  await render("/content/translations/de");
  await vi.waitFor(() => expect(testid("translations-text-general.close")).not.toBeNull());
  vi.mocked(client.preview.enter).mockClear();
  await fill(document.body, "[data-testid='translations-text-general.close']", "Schließen");

  await usePerspective().set("published");

  expect(confirm).toHaveBeenCalledOnce();
  expect(client.preview.enter).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
  expect(testid("translations-status")?.textContent).toContain("offline");
});
