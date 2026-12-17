import type { Core } from "../../cms/runtime/types.ts";
import { mediaVersion } from "../images/decorate.ts";
import type { Storage } from "../storage/types.ts";

/** Headers for every served file. User files MAY be HTML or SVG; they MUST NOT run scripts on the host's origin. */
export const SAFE = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
};

/**
 * `Cache-Control` of a served file or variant. Without a media `read` rule, anyone gets the same bytes, so a browser
 * MAY keep them for a day and a CDN for an hour. Not `immutable`: a key returns after a delete or move, so the cache
 * MUST expire. With a `read` rule, every request MUST reach the rule.
 */
const mediaCacheControl = (core: Core) =>
  core.schema.collections.media.access?.read === undefined
    ? "public, max-age=86400, s-maxage=3600"
    : "private, no-cache";

/**
 * `Cache-Control` and `ETag` of a served file, or of its variant `variant`. The tag names the row, its last write and
 * its size, so another file at the same key gets another tag. A variant's tag is weak: a later render of the same
 * modifiers MAY differ in bytes.
 */
export function mediaCacheHeaders(core: Core, doc: Record<string, any>, variant?: string) {
  const file = `${doc.id}-${mediaVersion(doc)}-${doc.size}`;
  const etag = variant === undefined ? `"${file}"` : `W/"${file}-${encodeURIComponent(variant)}"`;
  return { "cache-control": mediaCacheControl(core), etag };
}

/**
 * A 304 with `headers` when `If-None-Match` names their `etag`, by the weak comparison of RFC 9110. Callers MUST
 * check access first, and call it before they read storage.
 * @returns `undefined` without the header or without a match.
 */
export function notModified(ifNoneMatch: string | undefined, headers: { etag: string }) {
  if (!ifNoneMatch) return undefined;
  const opaque = (tag: string) => tag.trim().replace(/^W\//, "");
  const tags = ifNoneMatch.split(",").map(opaque);
  if (!tags.includes("*") && !tags.includes(opaque(headers.etag))) return undefined;
  return new Response(null, { status: 304, headers });
}

/** `bytes=a-b`, `bytes=a-` or `bytes=-n` of a file of `size` bytes. `null` for a range that does not fit. */
function parseRange(header: string, size: number) {
  const m = header.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

/** The whole file, or the part `range` asks for. `undefined` for a missing file. */
export async function serveFile(storage: Storage, doc: Record<string, any>, range?: string) {
  // With a range, one byte is enough to learn the size.
  const file = await storage.get(doc.key, range ? { start: 0, end: 0 } : undefined);
  if (!file) return undefined;

  const headers = { ...SAFE, "content-type": doc.mimeType, "accept-ranges": "bytes" };
  if (!range)
    return new Response(file.body, {
      headers: { ...headers, "content-length": String(file.size) },
    });

  await file.body.cancel();
  const bytes = parseRange(range, file.size);
  if (!bytes)
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${file.size}` },
    });

  const part = (await storage.get(doc.key, bytes))!;
  return new Response(part.body, {
    status: 206,
    headers: {
      ...headers,
      "content-length": String(bytes.end - bytes.start + 1),
      "content-range": `bytes ${bytes.start}-${bytes.end}/${file.size}`,
    },
  });
}
