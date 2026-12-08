import { API_BASE, MCP_PATH } from "../client/constants.ts";

// No imports besides the constants: browser code type-checks this file through `Core`.

/** What OAuth tokens of this site name: the issuer and the resource they are valid for. */
export type OAuthBinding = { issuer: string; resource: string };

/** The issuer and the resource of the OAuth server on `origin`. */
export function oauthBinding(origin: string): OAuthBinding {
  return { issuer: `${origin}${API_BASE}/auth`, resource: `${origin}${MCP_PATH}` };
}

/**
 * The root paths of the two OAuth discovery documents (RFC 9728 and RFC 8414). An agent asks for them outside
 * `API_BASE`, so every adapter MUST pass them to the CMS.
 */
export const PROTECTED_RESOURCE_PATH = `/.well-known/oauth-protected-resource${MCP_PATH}`;
export const AUTHORIZATION_SERVER_PATH = `/.well-known/oauth-authorization-server${API_BASE}/auth`;
