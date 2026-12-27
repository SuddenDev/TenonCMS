import { type Core, type Inner } from "../../cms/runtime/types.ts";
import { type ContentTarget, target } from "../targets.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { ValidationError } from "../../errors.ts";
import { hookArgs } from "../lifecycle/hook-args.ts";
import { runChangeHooks } from "../lifecycle/run-change-hooks.ts";
import { afterRead } from "../lifecycle/run-read-hooks.ts";
import { runFieldHooks } from "../../schema/runtime/run-field-hooks.ts";
import { DOCUMENT_LOCALES, GLOBAL_LOCALES } from "../../db/queries/document-sql.ts";
import { loadLocaleDoc } from "../../db/queries/locales/load-locale-doc.query.ts";
import { deleteLocale } from "../../db/queries/locales/delete-locale.query.ts";
import { locOf } from "../reads/loc-of.ts";
import { requireNoNestedAt } from "../integrity/require-no-nested.ts";
import { guard } from "../../access/rule.ts";
import { requireUnscheduled } from "../../schedule/operations/require-unscheduled.ts";

/**
 * Deletes the locale row of the scope's locale, then runs `afterChange` with the document as it is afterwards.
 *
 * @returns The document in the removed locale, without its localized values, or `undefined` when the collection document
 * does not exist.
 * @throws {ValidationError} For an unlocalized entry, the default locale, a locale without a version, the last locale row,
 * or a locale whose publish is scheduled. A global that was never saved has no version.
 * @throws {ConflictError} When a nested document has a version in the locale.
 * @throws {ForbiddenError} When the `update` rule denies.
 */
export async function removeLocalized(
  core: Core,
  s: Inner,
  name: ContentTarget,
  id: string | undefined,
) {
  const entry = target(core, name);
  const loc = await locOf(core, { ...s, fallback: false }, name);
  if (!loc) throw new ValidationError({ "": `"${name.name}" is not localized` });
  if (loc.locale === loc.defaultLocale)
    throw new ValidationError({ locale: "The default locale cannot be removed" });

  await guard(core, s, name, "update", { id });
  const db = await databaseForScope(core, s);
  const global = name.kind === "global";
  const before = await loadLocaleDoc(db, name, id ?? "", "drafts", loc);
  if (!before && !global) return undefined;
  if (!before?.locales.includes(loc.locale))
    throw new ValidationError({ locale: "No version in this locale" });
  if (before.locales.length === 1)
    throw new ValidationError({ locale: "The last locale cannot be removed" });
  await requireUnscheduled(db, name, id, loc.locale);
  if (!global) await requireNoNestedAt(core, s, name, id!, "version", [loc.locale]);

  await deleteLocale(
    db,
    global ? GLOBAL_LOCALES : DOCUMENT_LOCALES,
    global ? name.name : id!,
    loc.locale,
  );
  const stored = (await loadLocaleDoc(db, name, id ?? "", "drafts", loc))!;

  const operation = global ? "setGlobal" : "update";
  const args = hookArgs(s, name, { operation, id, originalDoc: before });
  await runFieldHooks("afterChange", entry.fields, stored, { ...args, data: stored });
  const doc = await runChangeHooks(core, s, name, "afterChange", stored, {
    operation,
    previousDoc: before,
  });
  return (await afterRead(core, s, name, [doc], operation))[0];
}
