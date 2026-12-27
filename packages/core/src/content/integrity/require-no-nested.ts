import type { Core, Inner } from "../../cms/runtime/types.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { findDocs } from "../../db/queries/documents/find-documents.query.ts";
import type { Loc } from "../../db/queries/document-sql.ts";
import type { Db } from "../../db/types.ts";
import { ConflictError } from "../../errors.ts";
import { locOf } from "../reads/loc-of.ts";
import { type ContentTarget, collectionTarget } from "../targets.ts";
import { isThere, nestedParentKey, NO_LANGUAGE, type Stage, stagesOf } from "./nested-stages.ts";

/**
 * Checks that no document sits inside `id` in a nested collection, with drafts as the admin lists them. `onDelete`
 * covers published parents and the drafts of every locale, but no draft of an unlocalized parent field.
 * @throws {ConflictError} With the nested documents as `references`.
 */
export async function requireNoNested(core: Core, s: Inner, collection: string, id: string) {
  const parent = core.schema.collections[collection]?.nested?.parent;
  if (!parent) return;

  const nested = await findDocs(await databaseForScope(core, s), collection, {
    filters: [{ key: parent, op: "eq", value: id }],
    perspective: "drafts",
    loc: await locOf(core, { ...s, fallback: true }, collectionTarget(collection)),
  });
  refuse(collection, new Set(nested.map((d) => d.id as string)));
}

/**
 * Checks that no nested document needs what `id` is about to lose: its publish (`"live"`) or its version (`"version"`,
 * the publish included) in `languages`, by default the only one of a document without languages. Each language stands
 * for itself, except where the site falls back: then the default language carries the ones without a parent. A nested
 * document that is live counts for the parent it is live in and for the one its draft moves it to.
 * MUST run before the write. It does nothing outside a nested collection.
 * @throws {ConflictError} With the nested documents as `references`.
 */
export async function requireNoNestedAt(
  core: Core,
  s: Inner,
  target: ContentTarget,
  id: string,
  lost: Stage,
  languages: readonly string[] = [NO_LANGUAGE],
) {
  const key = nestedParentKey({ core, target });
  if (!key) return;

  const db = await databaseForScope(core, s);
  const site = await locOf(core, { ...s, fallback: undefined }, target);
  const stages = await stagesOf(db, target, id, site);
  if (!stages) return;

  const nested = new Set<string>();
  for (const stage of lost === "live" ? (["live"] as const) : (["version", "live"] as const)) {
    const left = new Set([...stages[stage]].filter((l) => !languages.includes(l)));
    for (const language of site?.locales ?? [NO_LANGUAGE])
      if (isThere(stages[stage], language, site) && !isThere(left, language, site))
        for (const doc of await nestedAt(db, target.name, { key, id }, stage, language, site))
          nested.add(doc);
  }
  refuse(
    target.name,
    nested,
    lost === "live"
      ? "Unpublish or move the nested documents first"
      : "Remove or move the nested documents in this language first",
  );
}

// The ids of the documents inside a parent that have a stage of their own in a language.
async function nestedAt(
  db: Db,
  collection: string,
  parent: { key: string; id: string },
  stage: Stage,
  language: string,
  site: Loc | undefined,
) {
  const loc = site && { ...site, locale: language, fallback: false };
  const inside = async (perspective: "drafts" | "published") =>
    (
      await findDocs(db, collection, {
        filters: [{ key: parent.key, op: "eq", value: parent.id }],
        perspective,
        loc,
      })
    ).filter((d) => !loc || d.locales.includes(language));

  const drafts = (await inside("drafts")).filter((d) => stage === "version" || d.publishedAt);
  return [...drafts, ...(await inside("published"))].map((d) => d.id as string);
}

function refuse(collection: string, nested: ReadonlySet<string>, message?: string) {
  if (nested.size)
    throw new ConflictError(
      [...nested].map((id) => ({ collection, id })),
      message,
      "NESTED",
    );
}
