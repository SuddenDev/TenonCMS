import { sql } from "kysely";
import { AGENT_TOKEN_CONFIG } from "../../../agent-tokens/types.ts";
import type { Db } from "../../types.ts";

/**
 * A row of better-auth's `apikey` table with its user, as {@link findAgentTokens} reads it. SQLite stores dates as
 * ISO strings; Postgres returns `Date`s.
 */
export type AgentTokenRow = {
  id: string;
  name: string;
  start: string | null;
  createdAt: string | number | Date;
  lastRequest: string | number | Date | null;
  expiresAt: string | number | Date;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
};

/**
 * Agent tokens with their users, oldest first. Never the token hash, and never an API key.
 * @param filter Only this token, or only the tokens of this user. Without it, every token.
 */
export async function findAgentTokens(db: Db, filter: { id?: string; userId?: string } = {}) {
  const { id, userId } = filter;
  const { rows } = await sql<AgentTokenRow>`
    SELECT k.id, k.name, k.start, k."createdAt", k."lastRequest", k."expiresAt",
      u.id AS "userId", u.name AS "userName", u.email AS "userEmail"
    FROM apikey k LEFT JOIN "user" u ON u.id = k."referenceId"
    WHERE k."configId" = ${AGENT_TOKEN_CONFIG}
      AND ${id === undefined ? sql`TRUE` : sql`k.id = ${id}`}
      AND ${userId === undefined ? sql`TRUE` : sql`k."referenceId" = ${userId}`}
    ORDER BY k."createdAt", k.id`.execute(db);
  return rows;
}
