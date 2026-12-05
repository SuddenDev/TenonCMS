import { ValidationError } from "../../errors.ts";
import type { Fields } from "../../schema/index.ts";
import {
  AUTHOR_KEYS,
  TEXT_TYPES,
  TIME_KEYS,
  filterable,
} from "../../schema/traversal/filterable.ts";
import type { Filter, FilterOp } from "../../db/queries/filter-sql.ts";
import type { Order } from "../../db/queries/documents/find-documents.query.ts";

/** A checked find: what `findDocs()` and `countDocs()` take. */
export type CheckedQuery = { filters: Filter[]; sort: Order[]; limit?: number; offset?: number };

const EQUAL: readonly FilterOp[] = ["eq", "ne", "in", "notIn"];
const RANGE: readonly FilterOp[] = [...EQUAL, "gt", "gte", "lt", "lte"];

// What a key accepts: its operators, the check for one value of it and whether `eq` and `ne` take `null`.
type Kind = { ops: readonly FilterOp[]; fits(value: unknown): boolean; nullable?: false };

const isBoolean = (v: unknown) => typeof v === "boolean";
const isString = (v: unknown) => typeof v === "string";
const isTime = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));

/**
 * Checks the `where`, `sort`, `limit` and `offset` of a find or count against the collection. Values come from
 * callers, so they are `unknown`. A `where` value is a plain value (`eq`), `null` or an object of operators; an
 * `undefined` value adds no filter. Only plain objects count as operators, so a `Date` is an invalid value. An
 * `orderable` collection also sorts by `custom`, its custom order, and without `sort` it sorts by it. Its `where` takes `custom: null`
 * for the documents no reorder has placed, and `{ ne: null }` for the others.
 * @returns The filters in `where` order, the sort keys, `limit` and `offset`.
 * @throws {ValidationError} For an unknown or unfilterable key, an operator the key does not take, a value that does
 * not fit the key, a bad sort key, or an invalid `limit` or `offset`. The error names the key or the option.
 */
export function validateQuery(
  { fields, orderable }: { fields: Fields; orderable?: boolean },
  options: { where?: unknown; sort?: unknown; limit?: number; offset?: number },
): CheckedQuery {
  const { limit, offset } = options;
  if (limit !== undefined && !(Number.isSafeInteger(limit) && limit > 0))
    throw new ValidationError({ limit: "Invalid limit" });
  if (offset !== undefined && !(Number.isSafeInteger(offset) && offset >= 0))
    throw new ValidationError({ offset: "Invalid offset" });

  const sort = orderOf(fields, options.sort, orderable);
  return {
    filters: filtersOf(fields, options.where, orderable),
    sort: sort.length || !orderable ? sort : [{ key: "custom", desc: false }],
    limit,
    offset,
  };
}

function filtersOf(fields: Fields, where: unknown, orderable = false) {
  if (where === undefined) return [];
  if (!isPlain(where)) throw new ValidationError({ where: "Invalid where" });

  const filters: Filter[] = [];
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;
    const kind = kindOf(fields, key, orderable);
    if (!kind) {
      const message = Object.hasOwn(fields, key)
        ? `Field "${key}" is not filterable`
        : `Unknown field "${key}"`;
      throw new ValidationError({ [key]: message });
    }

    for (const [op, v] of Object.entries(isPlain(value) ? value : { eq: value })) {
      if (v === undefined) continue;
      if (!isOp(kind.ops, op)) throw new ValidationError({ [key]: `Invalid operator "${op}"` });
      if (!fits(kind, op, v)) throw new ValidationError({ [key]: `Invalid value for "${op}"` });
      filters.push({ key, op, value: v });
    }
  }
  return filters;
}

// `createdBy` and `updatedBy` are user ids. Times are ISO strings. `hasDraft` is never empty. A place in the custom
// order means nothing on its own, so `custom` only tells whether there is one. Selects, relations, images, files and
// custom fields hold strings.
function kindOf(fields: Fields, key: string, orderable: boolean): Kind | undefined {
  if (AUTHOR_KEYS.includes(key)) return { ops: EQUAL, fits: isString };
  if (key === "hasDraft") return { ops: ["eq", "ne"], fits: isBoolean, nullable: false };
  if (TIME_KEYS.includes(key)) return { ops: ["eq", "ne", "gt", "gte", "lt", "lte"], fits: isTime };
  if (orderable && key === "custom") return { ops: ["eq", "ne"], fits: () => false };
  if (!filterable(fields, key)) return undefined;

  const { type } = fields[key];
  if (type === "number")
    return { ops: RANGE, fits: (v) => typeof v === "number" && Number.isFinite(v) };
  if (type === "date" || type === "datetime") return { ops: RANGE, fits: isString };
  if (type === "boolean") return { ops: ["eq", "ne"], fits: isBoolean };
  if (TEXT_TYPES.includes(type)) return { ops: [...EQUAL, "contains"], fits: isString };
  return { ops: EQUAL, fits: isString };
}

// `eq` and `ne` take `null` for an empty field. `in` and `notIn` take a list without `null`.
function fits(kind: Kind, op: FilterOp, value: unknown) {
  if (op === "in" || op === "notIn") return Array.isArray(value) && value.every(kind.fits);
  if (op === "eq" || op === "ne")
    return (value === null && kind.nullable !== false) || kind.fits(value);
  if (op === "contains") return typeof value === "string";
  return kind.fits(value);
}

function orderOf(fields: Fields, sort: unknown, orderable = false): Order[] {
  if (sort === undefined) return [];
  const keys: unknown = typeof sort === "string" ? [sort] : sort;
  if (!Array.isArray(keys)) throw new ValidationError({ sort: "Invalid sort" });

  return keys.map((k: unknown) => {
    if (typeof k !== "string") throw new ValidationError({ sort: "Invalid sort" });
    const desc = k.startsWith("-");
    const key = desc ? k.slice(1) : k;
    const known = TIME_KEYS.includes(key) || (orderable && key === "custom");
    if (!known && !filterable(fields, key))
      throw new ValidationError({ sort: `Unknown sort key "${key}"` });
    return { key, desc };
  });
}

const isOp = (ops: readonly FilterOp[], op: string): op is FilterOp => ops.some((o) => o === op);

// Operators MUST be a plain object. Query parsers build them without a prototype.
function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
