import { settings } from "../../presets/settings.ts";
import type { Collection, Field, Global, Schema } from "../../schema/index.ts";
import { structureFields } from "../../schema/traversal/localized-fields.ts";
import { STRUCTURE_SETTINGS } from "../../content/reads/loc-of.ts";
import type { SettingsOptions } from "./options.ts";

/**
 * Create (default) site settings and add custom globals to the settings section in admin
 * @param schema The generated schema that contains the collections and globals
 * @param option Disable all or individual preset setting schemas
 * @param hasMedia Indicates whether the media fields should be included in the default site settings (e.g. favicon or social media images)
 * @param localized Localizes the default globals. A replacement is taken as is.
 * @param translations Whether the config has interface texts. The switches of older versions then move too.
 * @returns The schema, whether the built-in `tenon:structure` global was added, and the old target ids to rename.
 * @throws For a taken name, or the old option `translations`.
 */
export function createSiteSettings(
  schema: Required<Schema>,
  option: false | SettingsOptions | undefined,
  hasMedia: boolean,
  localized = false,
  translations = false,
) {
  if (option === false)
    return {
      schema,
      structureSettings: false,
      renamed: translations ? renamedTargets(schema) : {},
    };
  if (option && "translations" in option)
    throw new Error("tenoncms: settings.translations is now settings.contentStructure");

  const defaults = settings();
  const { favicon, ...general } = defaults.general.fields;
  const { image, ...seo } = defaults.seo.fields;
  const globals: Record<string, Global> = {
    general: hasMedia ? defaults.general : { ...defaults.general, fields: general },
    seo: hasMedia ? defaults.seo : { ...defaults.seo, fields: seo },
  };
  const structure = localized && option?.contentStructure !== false && structureGlobal(schema);
  if (structure) globals[STRUCTURE_SETTINGS] = structure;

  // check if the global already exists in the schema to avoid duplicates and add custom globals to settings
  for (const name of Object.keys(globals)) {
    const chosen = option?.[name as keyof SettingsOptions];
    if (chosen === false) continue;
    if (Object.hasOwn(schema.globals, name))
      throw new Error(`tenoncms: duplicate global "${name}"`);
    schema.globals[name] =
      chosen ??
      (localized && name !== STRUCTURE_SETTINGS
        ? { ...globals[name]!, localized }
        : globals[name]!);
  }

  return {
    schema,
    structureSettings: !!structure,
    renamed: structure || translations ? renamedTargets(schema) : {},
  };
}

// Older versions store the switches as `translations`. A global of the host with that name keeps its rows. The global
// of the interface texts is added later, so it does not count here.
const renamedTargets = (schema: Required<Schema>): Record<string, string> =>
  Object.hasOwn(schema.globals, "translations")
    ? {}
    : { "global:translations": `global:${STRUCTURE_SETTINGS}` };

// One switch per localized entry with lists. Its default is the entry's `syncStructure`.
function structureGlobal(schema: Required<Schema>): Global | undefined {
  const entries: Array<[string, Collection | Global]> = [
    ...Object.entries(schema.collections),
    ...Object.entries(schema.globals),
  ];
  const fields: Record<string, Field> = {};
  for (const [name, entry] of entries) {
    if (!Object.keys(structureFields(entry)).length) continue;
    fields[name] = {
      type: "boolean",
      appearance: "switch",
      label: entry.label ?? name,
      description: {
        en: "Same content structure in all languages",
        de: "Gleiche Inhaltsstruktur in allen Sprachen",
        "fr-CA": "Même structure de contenu dans toutes les langues",
      },
      default: entry.syncStructure ?? true,
    };
  }
  if (!Object.keys(fields).length) return undefined;
  return {
    label: { en: "Content structure", de: "Inhaltsstruktur", "fr-CA": "Structure de contenu" },
    description: {
      en: "Whether new documents keep one structure in every language.",
      de: "Ob neue Dokumente in jeder Sprache dieselbe Struktur haben.",
      "fr-CA":
        "Indique si les nouveaux documents gardent la même structure dans toutes les langues.",
    },
    // The admin shows it on its Translations page.
    nav: { display: "none" },
    drafts: false,
    fields,
  };
}
