import { Hono } from "hono";
import type { Env } from "../../http/middleware/types.ts";
import type { Core } from "../../cms/runtime/types.ts";
import type { Collection } from "../../schema/index.ts";
import { isObject } from "../../schema/condition.ts";
import { collectionOf } from "./get-target.ts";
import { notFound } from "../../http/errors.ts";
import { parseBody } from "../../http/parse-body.ts";
import { readOptions } from "../../http/query/read-options.ts";

/**
 * `POST /collections/:name/:id/reorder`: puts the document before or after another, with `{ before }` or `{ after }`.
 * `sort` in the body first makes the order of that sort the custom order, read in the `locale` and `fallback` of the
 * query, as `GET /collections/:name` reads them.
 * @returns The route. It answers 204, 404 for a missing document, 400 for an invalid placement, sort, locale or
 * fallback, and 403 for a `sort` the `update` rule does not allow for every document.
 */
export function reorderEndpoint(core: Core) {
  const collections: Record<string, Collection> = core.schema.collections ?? {};

  return new Hono<Env>().post("/collections/:name/:id/reorder", async (c) => {
    const { name, fields } = collectionOf(collections, c.req.param("name"));
    const { locale, fallback } = c.req.query();
    const read = readOptions(collections, core.populate, fields, { locale, fallback });
    if (typeof read === "string") return c.json({ message: read }, 400);

    const body: unknown = await parseBody(c.req);
    // The local API checks the placement and the sort.
    const { sort, ...placement }: Record<string, any> = isObject(body) ? body : {};

    const placed = await c.var.cms.reorder(name, c.req.param("id"), placement as never, {
      sort,
      locale: read.locale,
      fallback: read.fallback,
    });
    if (!placed) throw notFound();
    return c.body(null, 204);
  });
}
