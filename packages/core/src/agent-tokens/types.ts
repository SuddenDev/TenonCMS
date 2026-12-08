// No runtime imports: the client and the admin import this file.

/** The configuration of agent tokens in better-auth's `apiKey()`. */
export const AGENT_TOKEN_CONFIG = "agent";

/** Every agent token starts with it, so `caller()` knows a token without a lookup. */
export const AGENT_TOKEN_PREFIX = "tnat_";

/** The lifetimes a token can get, in days. A token MUST expire. */
export const AGENT_TOKEN_DAYS = [30, 90, 365] as const;

/** One day in seconds, the unit of `expiresIn`. */
export const DAY_IN_SECONDS = 86_400;

/** An agent token as `GET /agent-tokens` lists it. The token itself is shown only once, when it is created. */
export type AgentToken = {
  id: string;
  name: string;
  /** The first characters of the token, to tell tokens apart. */
  start: string | null;
  /** The user the token acts as. `null` when that user no longer exists. */
  user: { id: string; name: string; email: string } | null;
  createdAt: string;
  /** `null` for a token that was never used. */
  lastUsedAt: string | null;
  expiresAt: string;
};

/** A token that was just created, with the secret. */
export type NewAgentToken = AgentToken & { token: string };
