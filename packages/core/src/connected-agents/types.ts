// No runtime imports: the client and the admin import this file.

/** An agent a user approved in the browser, as `GET /connected-agents` lists it: one OAuth consent. */
export type ConnectedAgent = {
  /** The id of the consent. */
  id: string;
  /** The agent's name from its client metadata document. `null` when the site no longer knows the client. */
  name: string | null;
  /** The host of the agent's client id, like `claude.ai`. */
  host: string;
  /** The user the agent acts as. `null` when that user no longer exists. */
  user: { id: string; name: string; email: string } | null;
  connectedAt: string;
};
