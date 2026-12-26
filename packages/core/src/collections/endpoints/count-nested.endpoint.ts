import { Hono } from "hono";
import type { Env } from "../../http/middleware/types.ts";
import type { Core } from "../../cms/runtime/types.ts";
import type { Collection } from "../../schema/index.ts";
import { collectionOf } from "./get-target.ts";
import { readOptions } from "../../http/query/read-options.ts";

/** The most ids one request counts: two chunks of the admin's pane list. */
export const MAX_NESTED_IDS = 100;

/**
 * `GET /collections/:name/nested-counts?id=a&id=b`: `{ counts }`, the number of documents the caller MAY read inside
 * each id, by id. `locale` and `fallback` apply.
 * @returns The route. A collection without `nested`, no id, more than {@link MAX_NESTED_IDS} ids, or a bad locale or
 * fallback answers 400.
 */
export function countNestedEndpoint(core: Core) {
  const collections: Record<string, Collection> = core.schema.collections ?? {};

  return new Hono<Env>().get("/collections/:name/nested-counts", async (c) => {
    const { name, fields } = collectionOf(collections, c.req.param("name"));
    if (!collections[name].nested) return c.json({ message: "Collection is not nested" }, 400);

    const ids = c.req.queries("id") ?? [];
    if (!ids.length || ids.length > MAX_NESTED_IDS)
      return c.json({ message: `Send 1 to ${MAX_NESTED_IDS} ids` }, 400);

    const { locale, fallback } = c.req.query();
    const read = readOptions(collections, core.populate, fields, { locale, fallback });
    if (typeof read === "string") return c.json({ message: read }, 400);
    const counts = await c.var.cms.countNested(name, ids, {
      locale: read.locale,
      fallback: read.fallback,
    });

    return c.json({ counts });
  });
}
