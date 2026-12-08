// The fake OAuth client of the tests. It MUST import nothing of core: `vi.mock()` loads it in place of
// `auth/public-fetch.ts`, before core.

/** The client id of the fake agent: the URL of its metadata document. */
export const CLIENT_ID = "https://agent.example/oauth/client.json";
export const CLIENT_NAME = "Test Agent";
/** The loopback redirect of the fake agent. */
export const REDIRECT = "http://127.0.0.1:33418/callback";

/** Stands in for `publicFetch()`: answers every request with the client's metadata document. */
export async function clientDocumentFetch(): Promise<Response> {
  return Response.json(
    {
      client_id: CLIENT_ID,
      client_name: CLIENT_NAME,
      redirect_uris: [REDIRECT],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { headers: { "cache-control": "max-age=60" } },
  );
}
