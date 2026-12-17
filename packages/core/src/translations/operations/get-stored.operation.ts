import type { Core, Scope } from "../../cms/runtime/types.ts";
import { contextOf, inner } from "../../cms/runtime/operation-context.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { globalTarget } from "../../content/targets.ts";
import { locOf } from "../../content/reads/loc-of.ts";
import { readDecision } from "../../access/read.ts";
import { enforce } from "../../access/rule.ts";
import { isObject } from "../../schema/condition.ts";
import { loadGlobal } from "../../db/queries/globals/load-global.query.ts";
import { TRANSLATIONS } from "../config/translations-global.ts";
import type { StoredTranslations, TranslationTexts } from "../types.ts";

/**
 * The code defaults and the stored texts of every locale, in the perspective of the scope. A normal read fills
 * missing texts, so the admin reads this to tell a missing text from one that equals the default locale's.
 * @throws {ForbiddenError} When the read rule of the global denies.
 */
export async function getStoredTranslations(
  core: Core,
  scope: Scope,
  texts: TranslationTexts,
): Promise<StoredTranslations> {
  const s = inner(core, scope, scope.transaction, contextOf(scope));
  const target = globalTarget(TRANSLATIONS);
  enforce(s, await readDecision(core, s, target));

  const db = await databaseForScope(core, s);
  const locales: StoredTranslations["locales"] = {};
  for (const locale of core.localization!.locales) {
    const loc = await locOf(core, { ...s, locale }, target);
    const row = await loadGlobal(db, TRANSLATIONS, s.perspective, loc);
    locales[locale] = {
      data: storedTexts(texts, row),
      updatedAt: row?.locales.includes(locale) ? row.updatedAt : null,
      hasDraft: row?.hasDraft ?? false,
    };
  }

  const defaults: StoredTranslations["defaults"] = {};
  for (const [group, { strings }] of Object.entries(texts))
    defaults[group] = Object.fromEntries(Object.entries(strings).map(([k, e]) => [k, e.default]));
  return { defaults, locales };
}

// The saved text of each configured text, `null` for none. Values of removed texts are left out.
function storedTexts(texts: TranslationTexts, row: Record<string, unknown> | undefined) {
  const data: StoredTranslations["locales"][string]["data"] = {};
  for (const [group, { strings }] of Object.entries(texts)) {
    const stored = isObject(row?.[group]) ? row[group] : {};
    data[group] = {};
    for (const key of Object.keys(strings)) {
      const value = stored[key];
      data[group][key] = typeof value === "string" && value ? value : null;
    }
  }
  return data;
}
