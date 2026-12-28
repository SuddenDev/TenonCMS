import type { Inner } from "../../cms/runtime/types.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { findDocs } from "../../db/queries/documents/find-documents.query.ts";
import { ValidationError } from "../../errors.ts";
import { levelsOf } from "../reads/read-documents.ts";
import { locOf } from "../reads/loc-of.ts";
import type { WriteState } from "../writes/write-document.ts";
import { isThere, nestedParentKey, NO_LANGUAGE, stagesOf } from "./nested-stages.ts";

/**
 * Checks that a document of a nested collection fits its parent in the language of the write. A document that is live,
 * or goes live, needs a live parent, also for a drafted move. Any other needs a parent with a version. No document sits
 * inside itself, and none below `nested.maxDepth`. A parent field that all languages share is checked in every language the document has.
 * Only a write that brings the document into the language, puts it live or moves it is checked, so content from before
 * the rule stays editable. An unknown parent is left to `checkRefs()`.
 * @throws {ValidationError} At the parent field.
 */
export async function requireParent(state: WriteState, data: Record<string, unknown>) {
  const { core, scope, target, id, mode, originalDoc, database, locale } = state;
  const key = nestedParentKey(state);
  const parent = key && data[key];
  if (!key || mode === "deletion-effect" || typeof parent !== "string" || !parent) return;

  const current = locale?.locale ?? NO_LANGUAGE;
  const moves = originalDoc?.[key] !== parent;
  const isFirst = !originalDoc || (!!locale && !originalDoc.locales.includes(current));
  if (!moves && !isFirst) return;

  const parentStages = await stagesOf(database, target, parent, locale);
  if (!parentStages) return;
  const own = id ? await stagesOf(database, target, id, locale) : undefined;
  const site = await locOf(core, { ...scope, fallback: undefined }, target);

  const isShared = !!locale && !locale.keys.includes(key);
  const languages = new Set([current, ...(isShared && moves ? (own?.version ?? []) : [])]);
  for (const language of languages) {
    const goesLive = language === current && mode !== "draft";
    const stage = goesLive || own?.live.has(language) ? "live" : "version";
    if (isThere(parentStages[stage], language, site)) continue;

    const action = stage === "live" ? "Publish" : "Save";
    const where = language === current ? "" : ` in "${language}"`;
    throw new ValidationError({ [key]: `${action} the parent${where} first` });
  }

  await requirePlace(state, { key, id, parent, languages });
}

type Place = { key: string; id?: string; parent: string; languages: Iterable<string> };

// Checks the place in the tree, as the lists show it. A save is checked against the drafts of others, too, because a
// loop there could never be published.
async function requirePlace(state: WriteState, at: Place) {
  const { core, scope, target, mode } = state;
  const maxDepth = core.schema.collections[target.name].nested!.maxDepth;
  if (!at.id && !maxDepth) return;

  const perspectives =
    mode === "draft" ? (["drafts"] as const) : (["drafts", "published"] as const);
  for (const language of at.languages)
    for (const perspective of perspectives) {
      const locale = language === NO_LANGUAGE ? scope.locale : language;
      const list = { ...scope, perspective, locale, fallback: true };

      const above = await levelsAbove(state, list, at);
      if (maxDepth && !(await fitsInto(state, list, at, maxDepth - above)))
        throw new ValidationError({ [at.key]: `Only ${maxDepth} levels are allowed` });
    }
}

// Walks up from the parent. Returns the number of levels above the document.
async function levelsAbove({ core, target }: WriteState, list: Inner, at: Place) {
  // `seen` ends the walk on a loop that is stored already.
  const seen = new Set<string>();
  let next: string | null | undefined = at.parent;
  while (next && !seen.has(next)) {
    if (next === at.id) throw new ValidationError({ [at.key]: "Cannot be inside itself" });
    seen.add(next);
    next = (await levelsOf(core, list, target.name, [next])).get(next);
  }
  return seen.size;
}

// Whether the document and the levels inside it fit into `levels`. It reads one level more than fits at most, so a
// stored loop ends, too.
async function fitsInto({ core, target }: WriteState, list: Inner, at: Place, levels: number) {
  const db = await databaseForScope(core, list);
  const loc = await locOf(core, list, target);
  if (!at.id) return levels >= 1;

  let ids = [at.id];
  for (let left = levels; ids.length; left--) {
    if (left < 1) return false;
    const inside = await findDocs(db, target.name, {
      filters: [{ key: at.key, op: "in", value: ids }],
      perspective: list.perspective,
      loc,
    });
    ids = inside.map((doc) => doc.id as string);
  }
  return true;
}
