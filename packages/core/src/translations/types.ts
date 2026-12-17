import type { Text } from "../admin/index.d.ts";

/** The text of the default language, or a text per language. */
export type TranslationDefault<L extends string = string> = string | { readonly [K in L]?: string };

/**
 * One interface text: its code default, or `{ label, default }`. A plain text counts for the default language only,
 * so the other languages show it as missing.
 */
export type TranslationString<L extends string = string> =
  | TranslationDefault<L>
  | {
      /** The label in the admin. Defaults to the key. */
      label?: Text;
      default: TranslationDefault<L>;
    };

/** A group of interface texts. */
export type TranslationGroup<L extends string = string> = {
  /** The name in the admin. Defaults to the key. */
  label?: Text;
  /** The texts by key, in the order the admin shows them. */
  strings: { readonly [key: string]: TranslationString<L> };
};

/** The interface texts of a site, by group. See `localization.translations`. */
export type Translations<L extends string = string> = {
  readonly [group: string]: TranslationGroup<L>;
};

/** A text as the runtime keeps it: its label and its code default per language. */
export type TranslationEntry = { label: Text; default: Record<string, string> };

/** The texts with every label and default filled, by group and key. */
export type TranslationTexts = Record<
  string,
  { label: Text; strings: Record<string, TranslationEntry> }
>;

// Generic inference skips excess property checks, so a language that is not in `L` maps to `never`.
type CheckDefault<D, L extends string> = D extends string
  ? D
  : { [K in keyof D]: K extends L ? D[K] : never };
type CheckString<E, L extends string> = E extends { default: infer D }
  ? { [K in keyof E]: K extends "default" ? CheckDefault<D, L> : E[K] }
  : CheckDefault<E, L>;
type StringsOf<G> = G extends { strings: infer S } ? S : never;

/** `TR` with `never` for each language in a code default that is not in `L`. */
export type CheckTranslations<TR, L extends string> = {
  [G in keyof TR]: {
    [P in keyof TR[G]]: P extends "strings"
      ? { [K in keyof TR[G][P]]: CheckString<TR[G][P][K], L> }
      : TR[G][P];
  };
};

/**
 * The type of the built-in `translations` global. `filled` exists in types only: a read returns every text, so
 * `getGlobal()` types each one as a `string`.
 */
export type TranslationsGlobal<TR> = {
  localized: true;
  filled: true;
  fields: {
    [G in keyof TR]: {
      type: "group";
      fields: { [K in keyof StringsOf<TR[G]>]: { type: "text" } };
    };
  };
};

/** The built-in `translations` global of the instance type, nothing without `localization.translations`. */
export type TranslationsGlobals<TR> = [TR] extends [undefined]
  ? unknown
  : { translations: TranslationsGlobal<TR> };

/** What `GET /translations` returns: the code defaults, and what each locale stores, without any default. */
export type StoredTranslations = {
  /** The code default of each text by group, key and locale. A plain text has the default locale only. */
  defaults: Record<string, Record<string, Record<string, string>>>;
  /** Each locale of the config. */
  locales: Record<
    string,
    {
      /** The saved text by group and key, the draft where there is one. `null` where nothing is saved. */
      data: Record<string, Record<string, string | null>>;
      /** When the locale last changed, for `updatedAt` of a write. `null` when it was never saved. */
      updatedAt: string | null;
      /** Whether the locale has a draft. */
      hasDraft: boolean;
    }
  >;
};
