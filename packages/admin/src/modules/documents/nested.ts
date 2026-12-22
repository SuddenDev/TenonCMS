import type { LocationQuery } from "vue-router";
import type { Nested } from "../../../../core/src/schema";
import { CONTENT } from "@/shared/options";

/**
 * The level a list of a nested collection shows. `parent`: the document whose nested documents are listed, `undefined`
 * for the top level. `all`: a search or filter covers every level, not only this one.
 */
export type Level = { parent?: string; all: boolean };

/** The level in the route query: `?parent=<id>` and `?levels=all`. A repeated or empty key counts as missing. */
export function levelOf(query: LocationQuery): Level {
  const parent = typeof query.parent === "string" && query.parent ? query.parent : undefined;
  return { parent, all: query.levels === "all" };
}

/** The route query of a level. It leaves out what is the default: the top level and the current level only. */
export function levelQuery({ parent, all }: Level): Record<string, string> {
  return { ...(parent && { parent }), ...(all && { levels: "all" }) };
}

/**
 * The route that shows `next` in the list of collection `name`. `current` is what the route shows now: the open
 * document's `id`, if any, and the query. The document stays open while the level stays, as when a search covers every
 * level. A new level closes it, because it belongs to the list before.
 */
export function levelRoute(
  name: string,
  current: { id?: string; query: LocationQuery },
  next: Level,
): { path: string; query: Record<string, string> } {
  const list = `${CONTENT}/collections/${name}`;
  const stays = current.id && levelOf(current.query).parent === next.parent;
  return { path: stays ? `${list}/${current.id}` : list, query: levelQuery(next) };
}

/**
 * The id in the parent field of a document, as an id or a populated document.
 * @returns `null` for none, `undefined` when the document does not hold the field.
 */
export function parentIdOf(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  const held = typeof value === "object" && value !== null ? (value as { id?: unknown }).id : value;
  return typeof held === "string" && held ? held : null;
}

/**
 * The `where` that keeps a list to its level: documents whose parent field holds `level.parent`, or that have none on
 * the top level. A search or filter with `level.all` covers every level.
 * @returns An empty `where` for a collection without `nested`.
 */
export function levelWhere(
  nested: Nested | undefined,
  level: Level,
  searching: boolean,
): Record<string, string | null> {
  if (!nested || (searching && level.all)) return {};
  return { [nested.parent]: level.parent ?? null };
}
