import { sql } from "kysely";
import { AGENT_TOKEN_CONFIG } from "../../../agent-tokens/types.ts";
import type { Db } from "../../types.ts";

/** Deletes every agent token of a user. API keys the user created stay. */
export async function deleteAgentTokensOf(db: Db, userId: string) {
  await sql`
    DELETE FROM apikey WHERE "referenceId" = ${userId} AND "configId" = ${AGENT_TOKEN_CONFIG}`.execute(
    db,
  );
}
