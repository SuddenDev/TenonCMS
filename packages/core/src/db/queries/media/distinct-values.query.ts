import { jsonAt } from "../document-sql.ts";
import { filterCondition } from "../filter-sql.ts";
import { sql } from "kysely";
import type { Db } from "../../types.ts";

/**
 * The distinct values of a top-level key in `collection`, e.g. the folders of `media`, among the documents that match
 * `where`: equality filters like the read rule's in `findDocs()`. The keys MUST be checked against the schema first.
 * @returns The values, in no order.
 */
export async function distinctValues(
  db: Db,
  collection: string,
  key: string,
  where: Record<string, unknown> = {},
) {
  let query = db
    .selectFrom("cms_documents")
    .select(sql<unknown>`DISTINCT ${jsonAt(db, key)}`.as("value"))
    .where("collection", "=", collection);
  for (const [key, value] of Object.entries(where))
    query = query.where(filterCondition(db, { key, op: "eq", value }));

  const rows = await query.execute();
  return rows.map((r) => r.value);
}
