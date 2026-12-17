import { isObject } from "../../schema/condition.ts";
import type { HookArgs } from "../../schema/index.ts";
import type { TranslationTexts } from "../types.ts";

type Doc = Record<string, unknown>;

/**
 * The `afterRead` hook of the texts global. Each text takes the first that exists: the saved text of the language,
 * its code default, the saved text of the default language, then the code default of the default language. Hooks run
 * before `select`, so it fills every text and `select` keeps what the caller asked for.
 *
 * The last two steps are one nested read of the default language, in the perspective of the call, or in the drafts
 * one for the result of a draft write. It runs only when a text is still missing, so never for the default language.
 */
export const fillTexts =
  (texts: TranslationTexts, defaultLocale: string) =>
  async ({ docs, global, locale = defaultLocale, cms, draft }: HookArgs & { docs: Doc[] }) => {
    const missing: Array<[Doc, string, string]> = [];
    for (const doc of docs)
      for (const [group, { strings }] of Object.entries(texts)) {
        const stored = isObject(doc[group]) ? doc[group] : {};
        const filled: Record<string, string> = {};
        for (const [key, entry] of Object.entries(strings)) {
          const value = stored[key];
          const text = typeof value === "string" && value ? value : entry.default[locale];
          if (text) filled[key] = text;
          else missing.push([filled, group, key]);
        }
        doc[group] = filled;
      }
    if (!missing.length || locale === defaultLocale) return docs;

    const api = draft ? cms.withDrafts() : cms;
    const base = await api.getGlobal(global!, { locale: defaultLocale });
    for (const [filled, group, key] of missing)
      filled[key] = (base[group] as Record<string, string>)[key]!;
    return docs;
  };
