// Runs in the admin, the admin bar and the site's preview runtime, so it MUST have no imports besides types.
import type { AdminLocale } from "../index.d.ts";

/** The languages of the admin UI. Independent of the site's content locales. */
export const ADMIN_LOCALES = ["en", "de", "fr-CA"] as const satisfies readonly AdminLocale[];

/** `localStorage` key of the admin language. The admin bar reads it too. */
export const ADMIN_LOCALE_KEY = "tenon-admin-locale";

const base = (code: string) => code.split("-")[0].toLowerCase();

const supported = (code: string | null | undefined): code is AdminLocale =>
  (ADMIN_LOCALES as readonly string[]).includes(code ?? "");

/**
 * The stored choice when it is supported, else the language that shares its base with the first browser language that
 * has one, else `en`. So `fr-FR` picks `fr-CA`.
 */
export function pickAdminLocale(
  stored: string | null | undefined,
  languages: readonly string[],
): AdminLocale {
  if (supported(stored)) return stored;
  for (const language of languages) {
    const match = ADMIN_LOCALES.find((code) => base(code) === base(language));
    if (match) return match;
  }
  return "en";
}

/** The admin language stored on this origin, else the browser's. A throwing storage counts as none. */
export function currentAdminLocale(): AdminLocale {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(ADMIN_LOCALE_KEY);
  } catch {}
  return pickAdminLocale(stored, navigator.languages);
}
