import type { Db } from "../../types.ts";

const KEY = "contentVersion";

/**
 * The content version: a string that changes with every change of published content.
 * @returns The stored version, or `"0"` while nothing has changed it.
 */
export async function loadContentVersion(db: Db): Promise<string> {
  const row = await db
    .selectFrom("cms_meta")
    .select("value")
    .where("key", "=", KEY)
    .executeTakeFirst();
  return row?.value ?? "0";
}

/**
 * Gives the content a new version. Call it in the transaction of the change, so a rollback keeps the old one.
 * The value is the time plus random characters, so a restored or new database never repeats one.
 */
export async function bumpContentVersion(db: Db): Promise<void> {
  const value = Date.now().toString(36) + crypto.randomUUID().slice(0, 4);
  await db
    .insertInto("cms_meta")
    .values({ key: KEY, value })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value }))
    .execute();
}
