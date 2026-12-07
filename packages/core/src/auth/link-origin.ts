import type { Core } from "../cms/runtime/types.ts";

/**
 * The origin of links to this site that leave it, like an invite link or the part URLs of an agent's upload: of a
 * fixed better-auth `baseURL` (`auth.baseURL`, else `site.url`), else of the request.
 * @param requestUrl The URL of the request that asks for the link.
 */
export async function linkOrigin(core: Pick<Core, "auth">, requestUrl: string): Promise<string> {
  const { baseURL } = (await core.auth()).options;
  return new URL(typeof baseURL === "string" ? baseURL : requestUrl).origin;
}
