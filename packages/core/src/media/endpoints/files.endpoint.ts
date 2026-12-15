import { publishedMedia } from "../../access/read.ts";
import { Hono } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import type { Env } from "../../http/middleware/types.ts";
import { notFound } from "../../http/errors.ts";
import { mediaOf } from "../runtime/create-media-core.ts";
import { mediaCacheHeaders, notModified, serveFile } from "./serve-file.ts";

/** Public `GET /files/<key>`: the original file, with range support, or a 304 for a copy the caller holds. */
export function filesEndpoints(core: Core) {
  const { storage } = mediaOf(core);
  const api = new Hono<Env>();
  api.get("/files/:key{.+}", async (c) => {
    const doc = await publishedMedia(core, c.req.raw, c.req.param("key"));
    if (!doc) throw notFound();
    const caching = mediaCacheHeaders(core, doc);
    const unchanged = notModified(c.req.header("if-none-match"), caching);
    if (unchanged) return unchanged;

    const response = await serveFile(storage, doc, c.req.header("range"));
    if (!response) throw notFound();
    for (const [name, value] of Object.entries(caching)) response.headers.set(name, value);
    return response;
  });
  return api;
}
