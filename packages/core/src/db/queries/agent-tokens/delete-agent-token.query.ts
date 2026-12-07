import { sql } from "kysely";
import { AGENT_TOKEN_CONFIG } from "../../../agent-tokens/types.ts";
import type { Db } from "../../types.ts";

/**
 * Deletes one agent token. Never an API key.
 * @param userId Only when the token belongs to this user.
 * @returns Whether a token was deleted.
 */
export async function deleteAgentToken(db: Db, id: string, userId?: string) {
  const { numAffectedRows } = await sql`
    DELETE FROM apikey WHERE id = ${id} AND "configId" = ${AGENT_TOKEN_CONFIG}
      AND ${userId === undefined ? sql`TRUE` : sql`"referenceId" = ${userId}`}`.execute(db);
  return (numAffectedRows ?? 0n) > 0n;
}
