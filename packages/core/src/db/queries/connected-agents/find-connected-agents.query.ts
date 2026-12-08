import { sql } from "kysely";
import type { Db } from "../../types.ts";

/**
 * A row of better-auth's `oauthConsent` table with its client and its user, as {@link findConnectedAgents} reads it.
 * SQLite stores dates as ISO strings; Postgres returns `Date`s.
 */
export type ConnectedAgentRow = {
  id: string;
  clientId: string;
  clientName: string | null;
  createdAt: string | number | Date;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
};

/**
 * The OAuth consents with their clients and users, oldest first. Never a token.
 * @param filter Only this consent, or only the consents of this user. Without it, every consent.
 */
export async function findConnectedAgents(db: Db, filter: { id?: string; userId?: string } = {}) {
  const { id, userId } = filter;
  const { rows } = await sql<ConnectedAgentRow>`
    SELECT c.id, c."clientId", c."createdAt", o.name AS "clientName",
      u.id AS "userId", u.name AS "userName", u.email AS "userEmail"
    FROM "oauthConsent" c
      LEFT JOIN "oauthClient" o ON o."clientId" = c."clientId"
      LEFT JOIN "user" u ON u.id = c."userId"
    WHERE ${id === undefined ? sql`TRUE` : sql`c.id = ${id}`}
      AND ${userId === undefined ? sql`TRUE` : sql`c."userId" = ${userId}`}
    ORDER BY c."createdAt", c.id`.execute(db);
  return rows;
}
