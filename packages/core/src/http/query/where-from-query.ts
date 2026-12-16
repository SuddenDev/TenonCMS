import { AUTHOR_KEYS, TIME_KEYS, filterable } from "../../schema/traversal/filterable.ts";
import type { Field, Fields } from "../../schema/index.ts";

/** The query keys of a find or count that are options, not filters. A field with one of these names cannot be filtered. */
export const READ_QUERY_KEYS = [
  "limit",
  "offset",
  "sort",
  "populate",
  "depth",
  "select",
  "locale",
  "fallback",
  "alternates",
  "permalink",
  "richtext",
];

// The operators that take a list. The key repeats for each value.
const LIST_OPS = ["in", "notIn"];

// `title` or `title[contains]`.
const FILTER_KEY = /^([^[\]]+)(?:\[([a-zA-Z]+)\])?$/;

/**
 * Builds the `where` of a find or count from the query string, skipping {@link READ_QUERY_KEYS}. `?key=value` is an
 * equality filter and `?key[op]=value` an operator; `?key[in]=a&key[in]=b` lists the values of `in`. An empty value
 * adds no filter. `createdBy`, `updatedBy` and the times take text. The local API checks the operators and what the
 * caller MAY filter on. The objects have no prototype.
 * @param query Every value of each key, as `c.req.queries()` returns them.
 * @returns The filters, or `undefined` for an unknown field, a malformed key, a repeated key other than `in`, or a
 * value that does not fit its type.
 */
export function whereFromQuery(fields: Fields, query: Record<string, string[]>) {
  const where: Record<string, unknown> = Object.create(null);
  const operators: Record<string, Record<string, unknown>> = Object.create(null);
  for (const [param, values] of Object.entries(query)) {
    if (READ_QUERY_KEYS.includes(param)) continue;
    const [, key, op] = FILTER_KEY.exec(param) ?? [];
    const type = key ? typeOfKey(fields, key) : undefined;
    if (!type) return undefined;
    const list = LIST_OPS.includes(op ?? "");
    if (!list && values.length > 1) return undefined;

    const typed: unknown[] = [];
    for (const value of values.filter((v) => v !== "")) {
      // `contains` searches text, so `null` is the word.
      const v = op === "contains" ? value : coerce(type, value);
      if (v === undefined) return undefined;
      typed.push(v);
    }
    if (!typed.length) continue;

    if (op) (operators[key] ??= Object.create(null))[op] = list ? typed : typed[0];
    else where[key] = typed[0];
  }

  // `?views=2&views[gt]=1` is ambiguous.
  for (const key in operators) {
    if (key in where) return undefined;
    where[key] = operators[key];
  }
  return where;
}

// A query string as the field's type, so `?featured=true` matches a boolean. `null` matches an empty or missing
// field, like `null` in the local API. `undefined`: the value does not fit the type.
function coerce(type: Field["type"], value: string) {
  if (value === "null") return null;
  if (type === "number") {
    const n = value.trim() === "" ? NaN : Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  if (type !== "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

// The type a query value of `key` is read as. `undefined`: `where` does not take the key.
// `custom` is the custom order unless a field has the name. The local API checks that the collection is orderable.
function typeOfKey(fields: Fields, key: string): Field["type"] | undefined {
  if (key === "hasDraft") return "boolean";
  if (AUTHOR_KEYS.includes(key) || TIME_KEYS.includes(key)) return "text";
  if (filterable(fields, key)) return fields[key].type;
  return key === "custom" && !Object.hasOwn(fields, key) ? "number" : undefined;
}
