import type { Core, Scope } from "../../cms/runtime/types.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import type { Loc } from "../../db/queries/document-sql.ts";
import { loadGlobal } from "../../db/queries/globals/load-global.query.ts";
import { structureFields, localizedKeys } from "../../schema/traversal/localized-fields.ts";
import { type ContentTarget, target } from "../targets.ts";
import { TRANSLATIONS } from "../../translations/config/translations-global.ts";

/**
 * Describes how a read treats the locale rows of a collection or global, from the locale of the scope.
 * An entry with structure fields reads the `tenon:structure` global for its default sync state.
 * @returns The locale descriptor of the queries, or `undefined` for an entry that is not localized.
 */
export async function locOf(core: Core, s: Scope, name: ContentTarget): Promise<Loc | undefined> {
  const l = core.localization;
  const entry = target(core, name);
  if (!l || !entry.localized) return undefined;
  const structure = structureFields(entry);
  return {
    locale: s.locale ?? l.defaultLocale,
    defaultLocale: l.defaultLocale,
    // The interface texts fill each text in their `afterRead` hook. A fallback per group would hide code defaults.
    fallback: isTranslations(core, name) ? false : (s.fallback ?? l.fallback),
    keys: localizedKeys(entry),
    locales: l.locales,
    structure,
    syncDefault: Object.keys(structure).length ? await syncDefault(core, s, name) : false,
  };
}

const isTranslations = (core: Core, name: ContentTarget) =>
  !!core.translations && name.kind === "global" && name.name === TRANSLATIONS;

/** Whether documents of an entry that follow it use one structure: the `tenon:structure` setting, else the code default. */
export async function syncDefault(core: Core, s: Scope, name: ContentTarget) {
  const code = target(core, name).syncStructure ?? true;
  if (!core.structureSettings) return code;
  const value = (await structureSettingsOf(core, s))?.[name.name];
  return typeof value === "boolean" ? value : code;
}

type StructureSettings = ReturnType<typeof loadGlobal>;

// The `tenon:structure` global of each call, by the `context` that its nested calls share. `"changed"` after the call wrote it.
const loaded = new WeakMap<Scope["context"], StructureSettings | "changed">();

// Loads the global once per call. A call that changed it loads it each time, so a rollback shows too.
async function structureSettingsOf(core: Core, s: Scope): StructureSettings {
  // Nothing MAY await between the lookup and the `set()`, or reads that start together each load it.
  const db = await databaseForScope(core, s);
  const known = loaded.get(s.context);
  if (known && known !== "changed") return known;

  const load = loadGlobal(db, STRUCTURE_SETTINGS);
  // The context of an outer scope MAY live as long as the server, so only a nested scope keeps the result.
  if (s.nested && !known) {
    loaded.set(s.context, load);
    load.catch(() => loaded.get(s.context) === load && loaded.delete(s.context));
  }
  return load;
}

/** MUST run after a write to the `tenon:structure` global, so later reads of the same call see it. */
export const structureSettingsChanged = (s: Scope) => void loaded.set(s.context, "changed");

/** The name of the built-in global that holds the default sync state of each entry. */
export const STRUCTURE_SETTINGS = "tenon:structure";
