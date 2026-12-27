import { ValidationError } from "../../errors.ts";
import { levelsOf } from "../reads/read-documents.ts";
import { locOf } from "../reads/loc-of.ts";
import type { WriteState } from "../writes/write-document.ts";
import { isThere, nestedParentKey, NO_LANGUAGE, stagesOf } from "./nested-stages.ts";

/**
 * Checks that a document of a nested collection fits its parent in the language of the write. A document that is live,
 * or goes live, needs a live parent, also for a drafted move. Any other needs a parent with a version. No document sits
 * inside itself. A parent field that all languages share is checked in every language the document has.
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

  if (id) await requireNoLoop(state, { key, id, parent, languages });
}

// Walks up from the parent, as the lists show it. A save is checked against the drafts of others, too, because a loop
// there could never be published.
async function requireNoLoop(
  { core, scope, target, mode }: WriteState,
  at: { key: string; id: string; parent: string; languages: Iterable<string> },
) {
  const perspectives =
    mode === "draft" ? (["drafts"] as const) : (["drafts", "published"] as const);
  for (const language of at.languages)
    for (const perspective of perspectives) {
      const locale = language === NO_LANGUAGE ? scope.locale : language;
      const list = { ...scope, perspective, locale, fallback: true };
      // `seen` ends the walk on a loop that is stored already.
      const seen = new Set<string>();
      let next: string | null | undefined = at.parent;
      while (next && !seen.has(next)) {
        if (next === at.id) throw new ValidationError({ [at.key]: "Cannot be inside itself" });
        seen.add(next);
        next = (await levelsOf(core, list, target.name, [next])).get(next);
      }
    }
}
