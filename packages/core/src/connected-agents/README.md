# connected-agents

The agents a user approved in the browser with OAuth, and how to stop one. A connected agent is one OAuth consent: an agent's client and a user. Signing an agent in, the consent and the tokens are better-auth's: the `mcp()`, `jwt()` and `cimd()` plugins that [auth/config/oauth.ts](../auth/config/oauth.ts) appends. Checking an agent's token on a request is [auth](../auth/README.md)'s job (`caller()`, `oauthUser()`). This module lists the agents and revokes one. The routes exist only while [mcp](../mcp/README.md) is on.

## Follow a revoke

`DELETE /connected-agents/:id` flows through:

`endpoints/connected-agents.endpoint.ts` → `operations/revoke-connected-agent.operation.ts` → `db/queries/connected-agents/find-connected-agents.query.ts` → `db/queries/connected-agents/delete-connected-agents.query.ts`

The endpoint runs behind `session` and `apiKeyReach()`, so an API key cannot reach it, and `caller()` refuses an agent's token on this path, so an agent cannot manage agents. `revokeConnectedAgent()` answers 404 on a site without OAuth, for an unknown id and for another user's agent, unless the caller is an admin. The id is the id of the consent row.

It then deletes the agent's access tokens, refresh tokens and consent, in that order, for that client and user. better-auth's own `delete-consent` deletes only the consent and leaves the refresh token valid, so core deletes the rows itself. The delete runs without a transaction: a failure in the middle leaves the consent, so the agent stays listed and can be revoked again. An access token the agent holds is a JWT that no row backs. It works until it expires, for up to an hour. Checking each call against the token table would cost a query per request.

A user lists their own agents; an admin lists every agent with `?all=true`. Deleting a user deletes their agents (`user.delete.after` in [auth/config/build-options.ts](../auth/config/build-options.ts)), and a full restore empties the OAuth tables (`transfer/operations/full-tables.ts`).

## Files

| Path                                             | What it does                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| `types.ts`                                       | `ConnectedAgent`. No runtime imports: the client and the admin import it.      |
| `to-connected-agent.ts`                          | `toConnectedAgent()`: a consent row with its client and user to the API shape. |
| `operations/list-connected-agents.operation.ts`  | The agents of one user, or of every user. None on a site without OAuth.        |
| `operations/revoke-connected-agent.operation.ts` | Deletes an agent's tokens and consent: a user their own, an admin any.         |
| `endpoints/connected-agents.endpoint.ts`         | Protected: `GET /connected-agents`, `DELETE /connected-agents/:id`.            |

Queries are in `db/queries/connected-agents/`. They read better-auth's tables with SQL, by the camelCase names better-auth gives them on every database. Tests are in `tests/mcp-oauth.test.ts`.
