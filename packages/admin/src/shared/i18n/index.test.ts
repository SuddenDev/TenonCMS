// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { i18n, localeShown, useAdminLocale } from "./index";

const { locale } = useAdminLocale();
const { t } = i18n.global;

afterEach(() => void (locale.value = "en"));

it("loads the messages of a language when someone picks it", async () => {
  expect(i18n.global.availableLocales).toEqual(["en"]);

  locale.value = "de";
  await localeShown();

  expect(t("common.cancel")).toBe("Abbrechen");
  expect(document.documentElement.lang).toBe("de");
  expect(i18n.global.availableLocales).not.toContain("fr-CA");
});

it("shows the last choice when an earlier one is still loading", async () => {
  locale.value = "fr-CA";
  const french = localeShown();
  locale.value = "en";
  await french;

  expect(t("common.cancel")).toBe("Cancel");
  expect(document.documentElement.lang).toBe("en");
});

it("keeps the language before when the messages do not load", async () => {
  vi.resetModules();
  vi.doMock("./de", () => {
    throw new Error("offline");
  });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const fresh = await import("./index");

  fresh.useAdminLocale().locale.value = "de";
  await fresh.localeShown();

  expect(fresh.i18n.global.t("common.cancel")).toBe("Cancel");
  expect(fresh.i18n.global.locale.value).toBe("en");
  expect(error).toHaveBeenCalled();
  vi.doUnmock("./de");
});
