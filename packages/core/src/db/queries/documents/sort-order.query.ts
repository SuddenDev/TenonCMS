import { sql } from "kysely";
import type { Db } from "../../types.ts";
import { inIds } from "../document-sql.ts";

/**
 * The place of a document in the custom order of its collection.
 * @returns The place, `null` for a document no reorder has placed yet, or `undefined` for a missing document.
 */
export async function loadSortOrder(db: Db, collection: string, id: string) {
  const row = await db
    .selectFrom("cms_documents")
    .select("sort_order")
    .where("collection", "=", collection)
    .where("id", "=", id)
    .executeTakeFirst();
  return row && row.sort_order;
}

/**
 * The place nearest to `at` on one side among the documents of a collection, `at` included, so an equal place shows.
 * @param exclude The ids to leave out: the moved document and the one it goes next to.
 * @returns The place, or `undefined` when no document lies on that side.
 */
export async function nearestSortOrder(
  db: Db,
  collection: string,
  at: number,
  side: "before" | "after",
  exclude: readonly string[],
) {
  const row = await db
    .selectFrom("cms_documents")
    .select((eb) =>
      (side === "after" ? eb.fn.min("sort_order") : eb.fn.max("sort_order")).as("place"),
    )
    .where("collection", "=", collection)
    .where("sort_order", side === "after" ? ">=" : "<=", at)
    .where("id", "not in", exclude)
    .executeTakeFirst();
  return row?.place ?? undefined;
}

/**
 * The highest place in the custom order of a collection.
 * @returns The place, or `undefined` when no reorder has placed a document yet.
 */
export async function lastSortOrder(db: Db, collection: string) {
  const row = await db
    .selectFrom("cms_documents")
    .select((eb) => eb.fn.max("sort_order").as("place"))
    .where("collection", "=", collection)
    .executeTakeFirst();
  return row?.place == null ? undefined : Number(row.place);
}

/**
 * Orders `ids` among themselves in the places they hold now: the lowest place goes to the first id, and so on. The other
 * documents of the collection keep theirs, so a level of a nested collection takes a new order alone. Every id MUST have
 * a place, e.g. after {@link placeUnordered}.
 */
export async function reslotSortOrder(db: Db, collection: string, ids: readonly string[]) {
  if (!ids.length) return;
  const rows = await db
    .selectFrom("cms_documents")
    .select("sort_order")
    .where("collection", "=", collection)
    .where(inIds(db, ids))
    .execute();
  const places = rows.map((r) => Number(r.sort_order)).sort((a, b) => a - b);
  for (const [i, id] of ids.entries()) await setSortOrder(db, collection, id, places[i]!);
}

/** Sets the place of one document. */
export async function setSortOrder(db: Db, collection: string, id: string, place: number) {
  await db
    .updateTable("cms_documents")
    .set({ sort_order: place })
    .where("collection", "=", collection)
    .where("id", "=", id)
    .execute();
}

/**
 * Places the documents of a collection that have no place yet before the first placed one, newest first. Reads show
 * them in that order already, so nothing moves.
 */
export async function placeUnordered(db: Db, collection: string) {
  const unplaced = await db
    .selectFrom("cms_documents")
    .select("id")
    .where("collection", "=", collection)
    .where("sort_order", "is", null)
    .orderBy("created_at", "desc")
    .orderBy(sql`rowid`, "desc")
    .execute();
  if (!unplaced.length) return;

  const first = await db
    .selectFrom("cms_documents")
    .select((eb) => eb.fn.min("sort_order").as("place"))
    .where("collection", "=", collection)
    .executeTakeFirst();
  const ids = unplaced.map((r) => r.id);
  const start = first?.place == null ? 0 : Number(first.place) - ids.length - 1;
  await number(db, collection, ids, start);
}

/**
 * Places every document of a collection at 1, 2, 3 and so on: the ids of `first` in their order, then the others in
 * their current order.
 * @param first Ids of the collection, e.g. the order of a sort.
 */
export async function renumberSortOrder(db: Db, collection: string, first: readonly string[] = []) {
  const current = await db
    .selectFrom("cms_documents")
    .select("id")
    .where("collection", "=", collection)
    .orderBy("sort_order", (o) => o.asc().nullsFirst())
    .orderBy("created_at", "desc")
    .orderBy(sql`rowid`, "desc")
    .execute();
  const listed = new Set(first);
  const rest = current.map((r) => r.id).filter((id) => !listed.has(id));
  await number(db, collection, [...first, ...rest], 0);
}

// ponytail: one UPDATE per document. Fine for collections that editors order by hand; batch it when one holds tens of
// thousands of documents.
async function number(db: Db, collection: string, ids: readonly string[], after: number) {
  for (const [i, id] of ids.entries()) await setSortOrder(db, collection, id, after + i + 1);
}
