import { type Loc, type Perspective, selectDocs, jsonAt, containsText } from "../document-sql.ts";
import { type Filter, filterCondition, isOrderKey, valueAt } from "../filter-sql.ts";
import { toDoc } from "../../map-document.ts";
import { isPostgres } from "../../create-db.ts";
import { sql } from "kysely";
import type { Db } from "../../types.ts";
import type { Fields } from "../../../schema/index.ts";
import { TEXT_TYPES } from "../../../schema/traversal/filterable.ts";

/** One key of the order of a find. The key MUST be checked against the schema first. */
export type Order = { key: string; desc: boolean };

type Query = {
  id?: string;
  /** Checked filters. Every one MUST match. */
  filters?: readonly Filter[];
  /** The `where` of the read rule: equality filters that apply on top, so `filters` cannot widen it. */
  access?: Record<string, unknown>;
  search?: { key: string; query: string };
  perspective?: Perspective;
  /** Reads a localized collection in a locale. A filter on a localized key matches the value a read returns. */
  loc?: Loc;
  /** The collection's fields. Number fields then compare and sort as numbers on Postgres, and text sorts without case. */
  fields?: Fields;
};

type DocsQuery = ReturnType<typeof selectDocs>;

/**
 * Documents of a collection in the order of `sort`, then newest first. Empty values sort last. `createdAt` breaks ties
 * with `rowid`, so pages of `limit` and `offset` do not overlap. `custom` is the custom order: documents a reorder has
 * not placed yet come first, newest first. The keys MUST be checked against the schema before they get here.
 */
export async function findDocs(
  db: Db,
  collection: string,
  {
    sort = [],
    limit,
    offset,
    ...options
  }: Query & { sort?: readonly Order[]; limit?: number; offset?: number } = {},
) {
  let query = ordered(db, matching(db, collection, options), sort, options);

  if (limit) query = query.limit(limit);
  // SQLite takes `OFFSET` only after a `LIMIT`; `-1` is none.
  else if (offset && !isPostgres(db)) query = query.limit(-1);
  if (offset) query = query.offset(offset);

  return (await query.execute()).map((r) => toDoc(r, options.loc));
}

/** The number of documents that {@link findDocs} would return without `limit` and `offset`. */
export async function countDocs(db: Db, collection: string, options: Query = {}) {
  const row = await matching(db, collection, options)
    .clearSelect()
    .select(sql<number | string>`COUNT(*)`.as("count"))
    .executeTakeFirstOrThrow();
  return Number(row.count);
}

/**
 * The number of documents that {@link findDocs} would return, per value of `key`. `key` MUST be checked against the
 * schema first.
 * @returns A count for each value that at least one matching document has. Documents without a value are left out.
 */
export async function countDocsBy(
  db: Db,
  collection: string,
  key: string,
  options: Query = {},
): Promise<Map<string, number>> {
  const value = valueAt(db, key, options.fields, options.perspective, options.loc);
  // `GROUP BY 1` names the selected value, so Postgres does not compare two copies of its parameters.
  const rows = await matching(db, collection, options)
    .clearSelect()
    .select([value.as("value"), sql<number | string>`COUNT(*)`.as("count")])
    .groupBy(sql`1`)
    .execute();

  const counts = new Map<string, number>();
  for (const { value: v, count } of rows) if (typeof v === "string") counts.set(v, Number(count));
  return counts;
}

// The rows a perspective sees that match every condition.
function matching(
  db: Db,
  collection: string,
  { id, filters = [], access = {}, search, perspective = "published", loc, fields }: Query,
) {
  let query = selectDocs(db, collection, perspective, loc);
  if (id !== undefined) query = query.where("cms_documents.id", "=", id);

  const rule = Object.entries(access).map(([key, value]): Filter => ({ key, op: "eq", value }));
  for (const filter of [...filters, ...rule])
    if (filter.value !== undefined)
      query = query.where(filterCondition(db, filter, fields, perspective, loc));

  if (search)
    query = query.where(containsText(db, jsonAt(db, search.key, perspective, loc), search.query));
  return query;
}

// Orders by each key of `sort`, then newest first. Text fields sort without case, so `apple` comes before `Banana` on
// every database. `rowid` orders documents created in the same millisecond. Unplaced documents lead the custom order,
// newest first, and `-custom` is its exact reverse, so they come last there.
function ordered(
  db: Db,
  query: DocsQuery,
  sort: readonly Order[],
  { fields = {}, perspective, loc }: Query,
) {
  const keys = sort.flatMap((o) =>
    isOrderKey(o.key, fields) ? [o, { key: "createdAt", desc: !o.desc }] : [o],
  );
  for (const { key, desc } of [...keys, { key: "createdAt", desc: true }]) {
    if (isOrderKey(key, fields)) {
      query = query.orderBy("cms_documents.sort_order", (o) =>
        desc ? o.desc().nullsLast() : o.asc().nullsFirst(),
      );
      continue;
    }
    const value = valueAt(db, key, fields, perspective, loc);
    const isText = Object.hasOwn(fields, key) && TEXT_TYPES.includes(fields[key].type);
    const by = isText ? sql`lower(${value})` : value;
    query = query.orderBy(by, (o) => (desc ? o.desc() : o.asc()).nullsLast());
    if (key === "createdAt") query = query.orderBy(sql`cms_documents.rowid`, desc ? "desc" : "asc");
  }
  return query;
}
