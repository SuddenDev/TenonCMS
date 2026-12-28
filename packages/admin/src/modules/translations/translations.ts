import type { InjectionKey, Ref, ShallowRef } from "vue";
import type { StoredTranslations } from "@core/translations/types";
import type { useLock } from "@/modules/documents/composables/useLock";
import type { Fields } from "@/shared/api";
import { text } from "@/shared/i18n";
import { CONTENT } from "@/shared/options";
import { requireInject } from "@/shared/utils";

/** The saved texts of one language by group and key. `null`: nothing saved. `""`: the editor cleared the field. */
export type Texts = Record<string, Record<string, string | null>>;

/** What the list of languages and the open language share: the stored state, and the texts as edited. */
export type TranslationsState = {
  stored: ShallowRef<StoredTranslations | undefined>;
  /** The texts of each language as the page shows them. Edits change them in place. */
  values: Ref<Record<string, Texts>>;
  load: () => Promise<void>;
  /** Why the last `load()` failed, `""` after one that worked. */
  loadError: Ref<string>;
  /** One lock for the texts of every language. It belongs to the page, so a change of the language keeps it. */
  lock: ReturnType<typeof useLock>;
  /** Records a saved draft of `locale`. `updatedAt` is the token of its next save. */
  saved: (locale: string, updatedAt: string) => void;
};

export const translationsKey: InjectionKey<TranslationsState> = Symbol("translations");
export const injectTranslations = () => requireInject(translationsKey, "the translations");

export const TRANSLATIONS = "translations";
export const STRUCTURE = "tenon:structure";
export const translationsPath = `${CONTENT}/translations`;

/**
 * One text of a language as the page shows it. The field shows the saved text, else the code default of the language.
 * A text is missing without either, and changed when its saved text differs from its code default.
 */
export function textOf(
  defaults: StoredTranslations["defaults"],
  texts: Texts | undefined,
  locale: string,
  group: string,
  key: string,
) {
  const saved = texts?.[group]?.[key];
  const codeDefault = defaults[group]?.[key]?.[locale];
  return {
    value: saved ?? codeDefault ?? "",
    codeDefault,
    missing: !saved && !codeDefault,
    changed: !!saved && saved !== codeDefault,
  };
}

/** The `group.key` of every text of `locale` that is missing or changed. */
export function textsWhere(
  filter: "missing" | "changed",
  defaults: StoredTranslations["defaults"],
  texts: Texts | undefined,
  locale: string,
) {
  const found = new Set<string>();
  for (const [group, strings] of Object.entries(defaults))
    for (const key of Object.keys(strings))
      if (textOf(defaults, texts, locale, group, key)[filter]) found.add(`${group}.${key}`);
  return found;
}

/** Whether every word of `query` is in one of `parts`, case ignored. */
export function matchesQuery(query: string, parts: (string | undefined)[]) {
  const haystack = parts.join(" ").toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

/** One text as a row: `from` is the text to translate, the one of the default language or the code default. */
export type TextRow = ReturnType<typeof textOf> & {
  key: string;
  /** `group.key` */
  id: string;
  label: string;
  from: string;
};

export type TextGroup = { group: string; label: string; rows: TextRow[]; missing: number };

/**
 * The groups of texts that the page of `locale` shows, in schema order. A row stays when `pinned` has it, if set, and
 * when it matches `query`. A group without rows is left out.
 */
export function translationGroups(options: {
  fields: Fields;
  defaults: StoredTranslations["defaults"];
  /** The texts of each language. */
  values: Record<string, Texts>;
  locale: string;
  defaultLocale: string;
  pinned?: Set<string>;
  query: string;
}): TextGroup[] {
  const { defaults, values, locale, defaultLocale, pinned } = options;
  const query = options.query.trim();

  return Object.entries(options.fields).flatMap(([group, field]) => {
    const label = text(field.label) ?? group;
    const rows = Object.entries((field as { fields: Fields }).fields).flatMap(([key, f]) => {
      const own = textOf(defaults, values[locale], locale, group, key);
      const from =
        locale === defaultLocale
          ? (own.codeDefault ?? "")
          : textOf(defaults, values[defaultLocale], defaultLocale, group, key).value;
      const row = { key, id: `${group}.${key}`, label: text(f.label) ?? key, from, ...own };
      if (pinned && !pinned.has(row.id)) return [];
      return matchesQuery(query, [key, label, row.label, from, own.value]) ? [row] : [];
    });
    if (!rows.length) return [];
    return [{ group, label, rows, missing: rows.filter((r) => r.missing).length }];
  });
}

/**
 * Where `/content/translations` opens: the first language that is not the default one, else Content structure.
 * @returns `undefined` when there is neither, so the page shows its note.
 */
export function firstPath(
  hasTexts: boolean,
  hasStructure: boolean,
  locales: string[],
  defaultLocale: string | undefined,
) {
  const locale = locales.find((l) => l !== defaultLocale) ?? locales[0];
  if (hasTexts && locale) return `${translationsPath}/${locale}`;
  if (hasStructure) return `${translationsPath}/structure`;
  return undefined;
}
