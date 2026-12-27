import type { LocationQuery } from "vue-router";
import type { Nested } from "../../../../core/src/schema";
import { CONTENT } from "@/shared/options";

/**
 * The deepest open level of a nested collection, from the route query `?parent=<id>`: the document whose nested
 * documents the last pane lists. The open document sits in that level, or is that document itself.
 * @returns `undefined` for the top level. A repeated or empty key counts as missing.
 */
export function levelOf(query: LocationQuery): string | undefined {
  return typeof query.parent === "string" && query.parent ? query.parent : undefined;
}

/** The route query of a level. The top level needs none. */
export function levelQuery(parent: string | undefined): Record<string, string> {
  return parent ? { parent } : {};
}

/** The route of the list of collection `name` with the panes down to a level, and no open document. */
export const levelRoute = (name: string, parent: string | undefined) => ({
  path: `${CONTENT}/collections/${name}`,
  query: levelQuery(parent),
});

/**
 * The id in the parent field of a document, as an id or a populated document.
 * @returns `null` for none, `undefined` when the document does not hold the field.
 */
export function parentIdOf(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  const held = typeof value === "object" && value !== null ? (value as { id?: unknown }).id : value;
  return typeof held === "string" && held ? held : null;
}

/** Whether a document at `level`, `1` for the top level, MAY hold others under `nested.maxDepth`. */
export const canNest = (nested: Nested | undefined, level: number) =>
  !!nested && level < (nested.maxDepth ?? Infinity);

/**
 * The `where` that keeps a list to its level: documents whose parent field holds `parent`, or that have none on the top
 * level.
 * @returns An empty `where` for a collection without `nested`.
 */
export function levelWhere(
  nested: Nested | undefined,
  parent: string | undefined,
): Record<string, string | null> {
  return nested ? { [nested.parent]: parent ?? null } : {};
}
