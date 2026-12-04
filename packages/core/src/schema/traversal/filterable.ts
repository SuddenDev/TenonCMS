import { type Fields } from "../index.ts";

/** The user-id keys that `where` takes next to the fields. */
export const AUTHOR_KEYS: readonly string[] = ["createdBy", "updatedBy"];

/** The time keys that `where` and `sort` take next to the fields. Filters take ISO strings, the database milliseconds. */
export const TIME_KEYS: readonly string[] = ["createdAt", "updatedAt", "publishedAt"];

/** The field types whose filters take `contains` and that sort without case. */
export const TEXT_TYPES: readonly string[] = ["text", "textarea", "slug"];

/**
 * Checks whether `where` accepts `key`. Rich text, links, sizes, groups, arrays, blocks, joins and `many` relations, images, files and selects are not filterable.
 * @returns `false` for an unknown key too.
 */
export function filterable(fields: Fields, key: string) {
  if (!Object.hasOwn(fields, key)) return false;

  const field = fields[key];

  return (
    field.type !== "richtext" &&
    field.type !== "link" &&
    field.type !== "size" &&
    field.type !== "group" &&
    field.type !== "array" &&
    field.type !== "blocks" &&
    field.type !== "join" &&
    !("many" in field && field.many)
  );
}
