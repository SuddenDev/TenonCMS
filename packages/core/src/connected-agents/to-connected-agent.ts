import type { ConnectedAgentRow } from "../db/queries/connected-agents/find-connected-agents.query.ts";
import type { ConnectedAgent } from "./types.ts";

/** The API shape of a consent row. The host comes from the client id, which is the URL of the client's document. */
export function toConnectedAgent(row: ConnectedAgentRow): ConnectedAgent {
  return {
    id: row.id,
    name: row.clientName,
    host: URL.canParse(row.clientId) ? new URL(row.clientId).host : row.clientId,
    user: row.userId ? { id: row.userId, name: row.userName!, email: row.userEmail! } : null,
    connectedAt: new Date(row.createdAt).toISOString(),
  };
}
