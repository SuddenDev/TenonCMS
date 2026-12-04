import { Hono } from "hono";
import type { Env } from "../../http/middleware/types.ts";
import type { Core } from "../../cms/runtime/types.ts";
import type { Collection } from "../../schema/index.ts";
import { collectionOf } from "./get-target.ts";
import { readOptions } from "../../http/query/read-options.ts";
import { whereFromQuery } from "../../http/query/where-from-query.ts";

/**
 * `GET /collections/:name/count`: `{ count }`, the number of documents the caller MAY read that match the filters of
 * the query, as `GET /collections/:name` takes them. `locale` and `fallback` apply; other read options are ignored.
 * @returns The route. A bad filter, locale or fallback answers 400.
 */
export function countEndpoint(core: Core) {
  const collections: Record<string, Collection> = core.schema.collections ?? {};

  return new Hono<Env>().get("/collections/:name/count", async (c) => {
    const { name, fields } = collectionOf(collections, c.req.param("name"));

    const where = whereFromQuery(fields, c.req.queries());
    if (!where) return c.json({ message: "Invalid filter" }, 400);

    const { locale, fallback } = c.req.query();
    const read = readOptions(collections, core.populate, fields, { locale, fallback });
    if (typeof read === "string") return c.json({ message: read }, 400);
    const count = await c.var.cms.count(name, {
      where,
      locale: read.locale,
      fallback: read.fallback,
    });

    return c.json({ count });
  });
}
