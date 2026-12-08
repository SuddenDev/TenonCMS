# agent-tokens

Agent token management. A token lets an AI agent call `/mcp` as its user, with that user's role and access rules. Verifying a token on a request is [auth](../auth/README.md)'s job (`caller()`, `agentTokenUser()`), which also keeps a token off every other route. This module creates, lists and revokes tokens. Tokens live in better-auth's `apikey` table, in the `agent` configuration of `apiKeys()`; an [API key](../api-keys/README.md) is a row of the `default` configuration. The routes exist only while [mcp](../mcp/README.md) is on.

## Follow a create

`POST /agent-tokens` flows through:

`endpoints/agent-tokens.endpoint.ts` → `operations/create-agent-token.operation.ts` → better-auth's `createApiKey()` → `db/queries/agent-tokens/find-agent-tokens.query.ts`

The endpoint runs behind `session` and `apiKeyReach()`, so an API key cannot create a token, and `caller()` refuses a token on this path, so a token cannot create another. Every signed-in user creates tokens for themselves; no route creates one for another user. A role that `mcp.roles` gives no tool gets `403` (`canUseAgentTools()` of [mcp](../mcp/README.md)). `createAgentToken()` validates the body with zod: the name has 1 to 32 characters, and `expiresIn` is 30, 90 or 365 days in seconds (`AGENT_TOKEN_DAYS`). A token MUST expire. It calls better-auth without a request, which passes `apiKeyRoutesOff()`, with `configId: "agent"` and the user as `referenceId`. better-auth stores only a hash. The response holds the token once and answers `no-store`.

A user lists and revokes their own tokens; an admin lists every token with `?all=true` and revokes any. Revoking deletes the row: a token writes as its user, so no document names the token. Another user's token answers 404. Deleting a user deletes their tokens (`user.delete.after` in [auth/config/build-options.ts](../auth/config/build-options.ts)).

A host that replaces better-auth's `api-key` plugin loses agent tokens unless its plugin keeps a configuration with the id `agent`.

## Files

| Path                                         | What it does                                                                                                                                                                       |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`                                   | `AGENT_TOKEN_CONFIG`, `AGENT_TOKEN_PREFIX` (`tnat_`), `AGENT_TOKEN_DAYS`, `DAY_IN_SECONDS`, `AgentToken`, `NewAgentToken`. No runtime imports: the client and the admin import it. |
| `to-agent-token.ts`                          | `toAgentToken()`: a row with its user to the API shape, dates as ISO strings.                                                                                                      |
| `operations/create-agent-token.operation.ts` | Validates the input, creates the token through better-auth, returns it with `token`.                                                                                               |
| `operations/list-agent-tokens.operation.ts`  | The tokens of one user, or of every user, expired ones included.                                                                                                                   |
| `operations/revoke-agent-token.operation.ts` | Deletes a token: a user their own, an admin any.                                                                                                                                   |
| `endpoints/agent-tokens.endpoint.ts`         | Protected: `GET`/`POST /agent-tokens`, `DELETE /agent-tokens/:id`.                                                                                                                 |

Queries are in `db/queries/agent-tokens/`. They read better-auth's table with SQL and never select the token hash. Tests are in `tests/agent-tokens.test.ts`.
