import { sql } from "kysely";
import type { Db } from "../../types.ts";

/**
 * Deletes the OAuth consents of a user with their tokens, so the agents get no new token and have to ask again.
 * better-auth's own consent delete leaves the refresh tokens valid.
 * The tokens go first: a failed run then leaves a consent to delete again, never a token without one. An access
 * token row points to its refresh token, so it goes before it.
 * @param clientId Only the consent of this client. Without it, every consent of the user.
 */
export async function deleteConnectedAgents(db: Db, userId: string, clientId?: string) {
  const client = clientId === undefined ? sql`TRUE` : sql`"clientId" = ${clientId}`;
  for (const table of ["oauthAccessToken", "oauthRefreshToken", "oauthConsent"])
    await sql`DELETE FROM ${sql.table(table)} WHERE "userId" = ${userId} AND ${client}`.execute(db);
}
