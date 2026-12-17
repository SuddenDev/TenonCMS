import { useStorage } from "@vueuse/core";
import { computed, watch } from "vue";
import { createI18n } from "vue-i18n";
import en from "./en";
import { translate } from "../../../../core/src/admin/browser/text.ts";
import type { AdminLocale, Text } from "../../../../core/src/admin/index.d.ts";
import {
  ADMIN_LOCALE_KEY,
  ADMIN_LOCALES,
  pickAdminLocale,
} from "../../../../core/src/admin/browser/locale.ts";

export type Messages = typeof en;

declare module "vue-i18n" {
  export interface DefineLocaleMessage extends Messages {}
}

// English is the fallback of every language, so it is always there.
const load: Record<Exclude<AdminLocale, "en">, () => Promise<{ default: Messages }>> = {
  de: () => import("./de"),
  "fr-CA": () => import("./fr-ca"),
};

/** The name of each admin language in that language, as WordPress writes it. */
export const adminLocaleNames: Record<AdminLocale, string> = {
  en: "English",
  de: "Deutsch",
  "fr-CA": "Français du Canada",
};

// A throwing or missing storage only means the choice is not remembered. Without a choice, the browser language
// applies, so it is not written as a default.
const stored = useStorage(ADMIN_LOCALE_KEY, "", undefined, {
  onError: () => {},
  writeDefaults: false,
});
const locale = computed<AdminLocale>({
  get: () => pickAdminLocale(stored.value, navigator.languages),
  set: (code) => (stored.value = code),
});

export const i18n = createI18n<[Messages], AdminLocale, false>({
  legacy: false,
  locale: "en",
  fallbackLocale: "en",
  messages: { en } as Record<AdminLocale, Messages>,
});

async function show(code: AdminLocale) {
  if (code !== "en" && !i18n.global.availableLocales.includes(code))
    i18n.global.setLocaleMessage(code, (await load[code]()).default);
  // Another choice can win while the messages load.
  if (locale.value !== code) return;
  i18n.global.locale.value = code;
  // The admin page is a document of its own, so its `lang` follows the admin language.
  document.documentElement.lang = code;
}

let shown = Promise.resolve();
watch(locale, (code) => void (shown = show(code).catch(console.error)), {
  immediate: true,
  flush: "sync",
});

/** Resolves when the chosen admin language shows. If its messages do not load, the language before stays. */
export const localeShown = () => shown;

/** The language of the admin UI, kept in `localStorage`. It is independent of the content locales. */
export function useAdminLocale() {
  return { locale, locales: ADMIN_LOCALES };
}

/** A host's {@link Text} in the admin language. Reactive inside templates and computeds. */
export const text = (value: Text | undefined) => translate(value, i18n.global.locale.value);
