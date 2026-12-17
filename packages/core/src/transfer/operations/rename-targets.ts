import type { Core } from "../../cms/runtime/types.ts";
import type { TableName } from "../format.ts";
import type { ArchiveManifest } from "../read-archive.ts";

type Rows = Record<TableName, Record<string, unknown>[]>;

// The renames that apply to an archive. A localized target, or one next to the new id, is another global.
function renamesOf(core: Core, { localized }: ArchiveManifest) {
  return new Map(
    Object.entries(core.localized.renamed).filter(
      ([from, to]) => localized[from] === null && !Object.hasOwn(localized, to),
    ),
  );
}

/**
 * Gives the built-in targets of an older archive their current ids. It MUST run before the archive is checked.
 * @returns The manifest with the current ids.
 */
export function renameManifest<M extends ArchiveManifest | undefined>(core: Core, manifest: M): M {
  if (!manifest) return manifest;
  const renames = renamesOf(core, manifest);
  const rename = (id: string) => renames.get(id) ?? id;
  return {
    ...manifest,
    localized: Object.fromEntries(
      Object.entries(manifest.localized).map(([id, keys]) => [rename(id), keys]),
    ),
    targets: manifest.targets?.map(rename),
  };
}

/**
 * {@link renameManifest} for the rows.
 * @param manifest The manifest as the archive holds it, with the old ids.
 */
export function renameRows(core: Core, manifest: ArchiveManifest | undefined, rows: Rows): Rows {
  const renames = manifest && renamesOf(core, manifest);
  if (!renames?.size) return rows;
  return {
    ...rows,
    cms_globals: rows.cms_globals.map((r) => {
      const id = renames.get(`global:${r.name}`);
      return id ? { ...r, name: id.slice("global:".length) } : r;
    }),
    cms_versions: rows.cms_versions.map((r) => ({
      ...r,
      target: renames.get(r.target as string) ?? r.target,
    })),
  };
}
