import type { Global, Schema } from "../../schema/index.ts";
import type { Localization } from "../../cms/config/options.ts";
import type {
  TranslationDefault,
  TranslationString,
  TranslationTexts,
  Translations,
} from "../types.ts";
import { fillTexts } from "../reads/fill-texts.ts";

/** The name of the built-in global that holds the interface texts. */
export const TRANSLATIONS = "translations";

/**
 * Fills each label and turns each code default into a text per language.
 * @throws For a code default without a text in the default language, or with a language that is not in `locales`.
 */
export function resolveTranslations(
  options: Translations,
  { locales, defaultLocale }: Pick<Localization, "locales" | "defaultLocale">,
): TranslationTexts {
  const texts: TranslationTexts = {};
  for (const [group, { label, strings }] of Object.entries(options)) {
    texts[group] = { label: label ?? group, strings: {} };
    for (const [key, entry] of Object.entries(strings)) {
      const at = `localization.translations.${group}.${key}`;
      const { label: textLabel, default: value } = optionsOf(entry);
      const byLocale = (
        typeof value === "string" ? { [defaultLocale]: value } : { ...value }
      ) as Record<string, string>;
      for (const locale of Object.keys(byLocale))
        if (!locales.includes(locale))
          throw new Error(
            `tenoncms: ${at} names "${locale}", which is not in localization.locales`,
          );
      if (!byLocale[defaultLocale])
        throw new Error(`tenoncms: ${at} has no text for the default locale "${defaultLocale}"`);
      texts[group].strings[key] = { label: textLabel ?? key, default: byLocale };
    }
  }
  return texts;
}

/**
 * Adds the global of the interface texts to `schema`, in place: one localized `group` per group, with a `text` field
 * per text.
 * @throws When the host, a plugin or a preset has a global named `translations`.
 */
export function addTranslationsGlobal(
  schema: Required<Schema>,
  texts: TranslationTexts,
  defaultLocale: string,
) {
  if (Object.hasOwn(schema.globals, TRANSLATIONS))
    throw new Error(
      `tenoncms: global "${TRANSLATIONS}" is taken by localization.translations. Rename your global.`,
    );

  const fields: Global["fields"] = {};
  for (const [group, { label, strings }] of Object.entries(texts)) {
    const inner: Global["fields"] = {};
    for (const [key, entry] of Object.entries(strings))
      inner[key] = {
        type: "text",
        label: entry.label,
        hooks: {
          // A stored code default would hide a later change of it, and an empty text resets the field.
          beforeChange: {
            dropDefault: ({ value, locale }: { value?: string | null; locale?: string }) =>
              value === "" || value === entry.default[locale ?? defaultLocale] ? null : value,
          },
        },
      };
    fields[group] = { type: "group", label, fields: inner };
  }

  schema.globals[TRANSLATIONS] = {
    label: { en: "Interface texts", de: "Oberflächentexte", "fr-CA": "Textes de l’interface" },
    localized: true,
    nav: { display: "none" },
    visualEditing: false,
    fields,
    hooks: { afterRead: { fillTexts: fillTexts(texts, defaultLocale) } },
  };
}

// A record with a `default` key is the options form, so no locale MAY be named `default`.
const optionsOf = (entry: TranslationString) =>
  typeof entry === "object" && "default" in entry
    ? (entry as { label?: Global["label"]; default: TranslationDefault })
    : { label: undefined, default: entry as TranslationDefault };
