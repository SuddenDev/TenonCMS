import { cimd } from "@better-auth/cimd";
import { isLoopbackHost } from "@better-auth/core/utils/host";
import { mcp } from "@better-auth/mcp";
import type { BetterAuthOptions } from "better-auth";
import { jwt } from "better-auth/plugins/jwt";
import { oauthBinding } from "../oauth-binding.ts";
import { publicFetch } from "../public-fetch.ts";
import { authBaseURL } from "./base-url.ts";

/** The ids of the plugins of {@link oauthPlugins}. A host plugin with one of them replaces core's OAuth. */
const OAUTH_PLUGINS = ["jwt", "oauth-provider", "cimd"];

/**
 * better-auth's plugins that make the site an OAuth authorization server for `/mcp`: keys, the server and client ID
 * metadata documents. Dynamic client registration stays off. A session gets no JWT of its own.
 * @param origin The origin of {@link oauthOrigin}. The resource and the issuer hold it.
 * @param adminPath The admin's path. The consent page is the sign-in target too: it signs in first.
 */
export function oauthPlugins(origin: string, adminPath: string) {
  const consent = `${adminPath}/consent`;
  return [
    jwt({ disableSettingJwtHeader: true }),
    mcp({ resource: oauthBinding(origin).resource, loginPage: consent, consentPage: consent }),
    cimd({ fetchClientMetadataResource: publicFetch, metadataProfile: "mcp-2026-07-28" }),
  ];
}

/**
 * The origin core's OAuth is bound to: of the fixed base URL (`auth.baseURL`, `site.url` or better-auth's URL
 * variables), else in development of `devOrigin`, else of the adapter's hint. It MUST be `https`, or `http` on a
 * loopback host.
 * @param devOrigin The origin of the first request in development.
 * @returns `undefined` when core adds no OAuth: `mcp: false`, no admin, a host plugin that replaces one of core's,
 *   a base URL that follows the request, or no usable origin. `mcp()` throws without one.
 */
export function oauthOrigin(
  host: Pick<BetterAuthOptions, "baseURL" | "plugins">,
  core: { mcp?: boolean; adminPath?: string; siteUrl?: string },
  devOrigin?: string,
): string | undefined {
  if (!core.mcp || !core.adminPath) return;
  if (host.plugins?.some((plugin) => OAUTH_PLUGINS.includes(plugin.id))) return;
  const given = host.baseURL ?? core.siteUrl;
  if (typeof given === "object") return;

  const baseURL = authBaseURL(given, devOrigin);
  // The adapter's hint names the address it listens on, `[::1]` for example. Clients use the request's host.
  const value = typeof baseURL === "string" ? baseURL : (devOrigin ?? baseURL?.fallback);
  if (!value) return;
  const { protocol, hostname, origin } = new URL(value);
  const loopback = protocol === "http:" && isLoopbackHost(hostname);
  return protocol === "https:" || loopback ? origin : undefined;
}
