import { sql } from "kysely";
import type { Db } from "../../types.ts";
import { isApiKey } from "./api-key-sql.ts";

/**
 * Deletes an API key. Never a row of another configuration, like an agent token.
 * @returns Whether a key was deleted.
 */
export async function deleteApiKeyRow(db: Db, id: string) {
  const { numAffectedRows } =
    await sql`DELETE FROM apikey WHERE id = ${id} AND ${isApiKey()}`.execute(db);
  return (numAffectedRows ?? 0n) > 0n;
}
