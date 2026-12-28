import { schema } from "@/shared/api";

/** The base of preview URLs: the `site` option, else the admin's origin. */
export const siteUrl = () => schema.value.site ?? location.origin;

/**
 * Resolves a preview URL against the site. Only http(s) URLs reach the iframe and `window.open`.
 * @returns The absolute URL, or `null` for no URL or another protocol.
 */
export function safeUrl(value: string | null): string | null {
  try {
    const url = new URL(value ?? "", siteUrl());
    return value !== null && /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
