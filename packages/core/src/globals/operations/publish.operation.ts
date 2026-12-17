import type { Core, Scope } from "../../cms/runtime/types.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { runOperation } from "../../content/lifecycle/run-operation.ts";
import { globalTarget } from "../../content/targets.ts";
import { locOf } from "../../content/reads/loc-of.ts";
import { readGlobal } from "../../content/reads/read-global.ts";
import { publish as publishDocument } from "../../content/writes/publish-document.ts";
import { guard } from "../../access/rule.ts";
import { GLOBAL_LOCALES } from "../../db/queries/document-sql.ts";
import { loadLocaleRows } from "../../db/queries/locales/load-locale-rows.query.ts";
import { loadSharedState } from "../../db/queries/locales/load-shared-state.query.ts";

export const publishGlobal = (core: Core, scope: Scope, name: string, updatedAt?: string) =>
  publishDocument(core, scope, globalTarget(name), undefined, updatedAt);

/**
 * Publishes the draft of every locale that has one, in one transaction, so all of them or none go live. A pending
 * shared draft publishes with the default locale, because each locale's publish also publishes the shared data. A
 * global that is not localized publishes as usual.
 * @returns The published global in the scope's locale.
 * @throws {ForbiddenError} When the `update` rule denies.
 */
export function publishGlobalLocales(core: Core, scope: Scope, name: string) {
  const target = globalTarget(name);
  return runOperation(core, scope, "setGlobal", target, { global: name }, async (s) => {
    const loc = await locOf(core, { ...s, fallback: false }, target);
    if (!loc) return publishDocument(core, s, target);
    await guard(core, s, target, "update");

    const db = await databaseForScope(core, s);
    const drafted = new Set(
      (await loadLocaleRows(db, GLOBAL_LOCALES, name)).filter((r) => r.draft).map((r) => r.locale),
    );
    if ((await loadSharedState(db, target, name))?.differs) drafted.add(loc.defaultLocale);

    for (const locale of loc.locales)
      if (drafted.has(locale)) await publishDocument(core, { ...s, locale }, target);
    return readGlobal(core, { ...s, perspective: "published" }, name, {});
  });
}
