import { classifyHost, isPublicRoutableHost } from "@better-auth/core/utils/host";

type Dns = { lookup(host: string, options: { all: true }): Promise<{ address: string }[]> };

/**
 * Fetches a public `https` URL for the server, so a caller cannot aim it at a host only the server reaches.
 * It follows no redirect: the caller checks each one.
 * - On Node the name resolves once, every address MUST be public and the connection goes to that address.
 * - On workerd nothing can pin an address. The host and the looked-up addresses MUST be public, then the runtime's
 *   `fetch` runs.
 * @throws {TypeError} For another scheme, credentials in the URL, another method than `GET` or `HEAD`, and a host
 *   that is not public.
 */
export async function publicFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (url.protocol !== "https:") throw new TypeError("The URL must use https");
  if (url.username || url.password) throw new TypeError("The URL must not hold credentials");
  if (method !== "GET" && method !== "HEAD") throw new TypeError("Only GET and HEAD are allowed");
  if (!isPublicRoutableHost(url.hostname)) throw new TypeError("The host must be public");

  if (globalThis.navigator?.userAgent !== "Cloudflare-Workers") {
    // A dynamic import keeps `node:https` out of a Worker's start.
    const { fetchClientMetadataResource } = await import("@better-auth/cimd/node");
    return fetchClientMetadataResource(input, init);
  }

  // ponytail: workerd cannot connect to a looked-up address, so a name MAY resolve differently for the fetch. Pin
  // the address when workerd's `fetch` or `node:https` can.
  if (classifyHost(url.hostname).literal === "fqdn") {
    // The admin type-checks this file without Node's types, so the module is typed here.
    const dns: Dns = await import("node:dns/promises" as string);
    const addresses = await dns.lookup(url.hostname, { all: true });
    if (!addresses.length || addresses.some(({ address }) => !isPublicRoutableHost(address)))
      throw new TypeError("The host must resolve to public addresses only");
  }
  return fetch(input, { ...init, redirect: "manual" });
}
