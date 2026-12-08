import type { AgentTokenRow } from "../db/queries/agent-tokens/find-agent-tokens.query.ts";
import type { AgentToken } from "./types.ts";

/** The API shape of a token row. */
export function toAgentToken(row: AgentTokenRow): AgentToken {
  const date = (value: string | number | Date) => new Date(value).toISOString();
  return {
    id: row.id,
    name: row.name,
    start: row.start,
    user: row.userId ? { id: row.userId, name: row.userName!, email: row.userEmail! } : null,
    createdAt: date(row.createdAt),
    lastUsedAt: row.lastRequest == null ? null : date(row.lastRequest),
    expiresAt: date(row.expiresAt),
  };
}
