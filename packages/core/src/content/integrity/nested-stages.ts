import type { Core } from "../../cms/runtime/types.ts";
import type { Loc } from "../../db/queries/document-sql.ts";
import type { Db } from "../../db/types.ts";
import type { ContentTarget } from "../targets.ts";
import { loadSource } from "../writes/write-document.ts";

/** How far a document of a nested collection is in a language. A document that is live has a version, too. */
export type Stage = "version" | "live";

/** The languages a document has at each stage. A document without languages has {@link NO_LANGUAGE}. */
export type Stages = Record<Stage, ReadonlySet<string>>;

export const NO_LANGUAGE = "";

/** The key of the parent field of a nested collection, or `undefined` for any other target. */
export function nestedParentKey({ core, target }: { core: Core; target: ContentTarget }) {
  return target.kind === "collection"
    ? core.schema.collections[target.name].nested?.parent
    : undefined;
}

/** @returns The stages of a document as it is stored, or `undefined` when it does not exist. */
export async function stagesOf(
  db: Db,
  target: ContentTarget,
  id: string,
  loc: Loc | undefined,
): Promise<Stages | undefined> {
  const languages = (doc: Record<string, any>): string[] => (loc ? doc.locales : [NO_LANGUAGE]);
  const version = await loadSource(db, target, id, "drafts", loc);
  if (!version) return undefined;

  const live = await loadSource(db, target, id, "published", loc);
  return { version: new Set(languages(version)), live: new Set(live ? languages(live) : []) };
}

/**
 * Whether a document at `languages` is there for the documents inside it in `language`: itself, or its default language
 * where the site falls back. `site` MUST hold the site's own fallback, not that of a write.
 */
export const isThere = (languages: ReadonlySet<string>, language: string, site: Loc | undefined) =>
  languages.has(language) || (!!site?.fallback && languages.has(site.defaultLocale));
