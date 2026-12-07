import { sql } from "kysely";
import type { Db } from "../../types.ts";
import { isApiKey } from "./api-key-sql.ts";

/**
 * Sets `enabled` to false, so better-auth refuses the key.
 * @returns Whether an API key has this id.
 */
export async function disableApiKey(db: Db, id: string) {
  const { numAffectedRows } = await sql`
    UPDATE apikey SET enabled = false WHERE id = ${id} AND ${isApiKey()}`.execute(db);
  return (numAffectedRows ?? 0n) > 0n;
}
