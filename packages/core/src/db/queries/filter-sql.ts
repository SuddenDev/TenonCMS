import { type RawBuilder, sql } from "kysely";
import type { Db } from "../types.ts";
import { isPostgres } from "../create-db.ts";
import type { Fields } from "../../schema/index.ts";
import { TIME_KEYS } from "../../schema/traversal/filterable.ts";
import { type Loc, type Perspective, containsText, dataOf, inIds, jsonAt } from "./document-sql.ts";

/** The operators of a {@link Filter}. */
export type FilterOp = "eq" | "ne" | "in" | "notIn" | "contains" | "gt" | "gte" | "lt" | "lte";

/**
 * One condition of a find: `<key> <op> <value>`, on a top-level key of the data, `createdBy` / `updatedBy`, a time
 * (`createdAt`, `updatedAt`, `publishedAt`, as an ISO string), `hasDraft` or `custom`, the custom order. The key and value MUST
 * be checked against the schema first.
 */
export type Filter = { key: string; op: FilterOp; value: unknown };

// The meta keys that read one column of the document row. Times are milliseconds.
const META_COLUMNS: Record<string, string> = {
  createdBy: "cms_documents.created_by",
  updatedBy: "cms_documents.updated_by",
  createdAt: "cms_documents.created_at",
};

/** Whether `key` is the custom order, not a field named `custom` of a collection that is not orderable. */
export const isOrderKey = (key: string, fields: Fields = {}) =>
  key === "custom" && !Object.hasOwn(fields, key);

const COMPARE = { gt: ">", gte: ">=", lt: "<", lte: "<=" };

// Postgres reads JSON as text. Only text that is a number is cast, so a stray value reads as `NULL` instead of failing.
const NUMBER = `'^-?[0-9]+(\\.[0-9]+)?([eE][-+]?[0-9]+)?$'`;

/**
 * The condition of `filter`, with the value as a parameter. `null` with `eq` or `ne` means `IS NULL` or `IS NOT NULL`.
 * `ne` and `notIn` match an empty value too, as field conditions do. A time compares milliseconds, so its ISO value is
 * parsed. `hasDraft` takes a boolean. `fields`, `perspective` and `loc` work as in {@link valueAt}.
 * @returns The condition.
 */
export function filterCondition(
  db: Db,
  { key, op, value }: Filter,
  fields?: Fields,
  perspective?: Perspective,
  loc?: Loc,
): RawBuilder<boolean> {
  if (key === "hasDraft") {
    const draft = sql.raw(hasDraftAt(perspective ?? "published", loc));
    return (op === "eq") === value ? sql`(${draft})` : sql`NOT (${draft})`;
  }

  const field = valueAt(db, key, fields, perspective, loc);
  const v = TIME_KEYS.includes(key) && typeof value === "string" ? Date.parse(value) : value;
  if (op === "eq") return v === null ? sql`${field} IS NULL` : sql`${field} = ${v}`;
  if (op === "ne")
    return v === null ? sql`${field} IS NOT NULL` : sql`(${field} IS NULL OR ${field} <> ${v})`;
  if (op === "in") return inIds(db, v as unknown[], field);
  if (op === "notIn") return sql`(${field} IS NULL OR NOT ${inIds(db, v as unknown[], field)})`;
  if (op === "contains") return containsText(db, field, v as string);
  return sql`${field} ${sql.raw(COMPARE[op])} ${v}`;
}

/**
 * The value of a filter or sort key: a meta column, or the JSON value at a top-level key as {@link jsonAt} reads it.
 * Times are milliseconds. A localized read takes `updatedAt` and `publishedAt` from the locale rows, as `toDoc()` does.
 * On Postgres, a `number` field of `fields` reads as a number, so it compares and sorts by value.
 */
export function valueAt(
  db: Db,
  key: string,
  fields: Fields = {},
  perspective: Perspective = "published",
  loc?: Loc,
): RawBuilder<unknown> {
  if (Object.hasOwn(META_COLUMNS, key)) return sql.ref(META_COLUMNS[key]);
  if (isOrderKey(key, fields)) return sql.ref("cms_documents.sort_order");
  if (key === "updatedAt") return updatedAtOf(db, loc);
  if (key === "publishedAt") return publishedAtOf(perspective, loc);

  const value = jsonAt(db, key, perspective, loc);
  if (!isPostgres(db) || !Object.hasOwn(fields, key) || fields[key].type !== "number") return value;
  return sql`CASE WHEN ${value} ~ ${sql.raw(NUMBER)} THEN CAST(${value} AS double precision) END`;
}

// A localized document counts as updated when its locale row was.
function updatedAtOf(db: Db, loc?: Loc): RawBuilder<unknown> {
  if (!loc) return sql.ref("cms_documents.updated_at");
  const later = isPostgres(db) ? "GREATEST" : "MAX";
  return sql.raw(`${later}(cms_documents.updated_at, COALESCE(lr.updated_at, 0))`);
}

// The row a read takes its meta from: the requested locale's, or with fallback the default's when that is missing.
function publishedAtOf(perspective: Perspective, loc?: Loc): RawBuilder<unknown> {
  if (!loc) return sql.ref("cms_documents.published_at");
  if (!loc.fallback) return sql.ref("lr.published_at");
  return sql.raw(
    `CASE WHEN ${dataOf(perspective, "lr.")} IS NOT NULL THEN lr.published_at ELSE ld.published_at END`,
  );
}

// Whether the row a read takes its meta from has a draft, as `hasDraft` in `toDoc()`.
function hasDraftAt(perspective: Perspective, loc?: Loc) {
  if (!loc) return "cms_documents.draft IS NOT NULL";
  if (!loc.fallback) return "lr.draft IS NOT NULL";
  return `CASE WHEN ${dataOf(perspective, "lr.")} IS NOT NULL THEN lr.draft IS NOT NULL ELSE ld.draft IS NOT NULL END`;
}
