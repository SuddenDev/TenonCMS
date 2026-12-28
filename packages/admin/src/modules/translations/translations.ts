import type { InjectionKey, Ref, ShallowRef } from "vue";
import type { StoredTranslations } from "@core/translations/types";
import type { useLock } from "@/modules/documents/composables/useLock";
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
