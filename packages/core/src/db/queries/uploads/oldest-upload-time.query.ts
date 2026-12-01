import type { Db } from "../../types.ts";

/** When the oldest unfinished upload started, in epoch milliseconds, or `null` without one. */
export async function oldestUploadTime(db: Db) {
  const row = await db
    .selectFrom("cms_uploads")
    .select((eb) => eb.fn.min("created_at").as("oldest"))
    .executeTakeFirst();
  return row?.oldest == null ? null : Number(row.oldest);
}
