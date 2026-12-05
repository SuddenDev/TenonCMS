import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "../../http/middleware/types.ts";
import type { Core } from "../../cms/runtime/types.ts";
import { errorReply, notFound, type ErrorReply } from "../../http/errors.ts";
import { parseBody } from "../../http/parse-body.ts";
import { validateInput } from "../../schema/validation/validate-input.ts";
import { collectionOf } from "./get-target.ts";

/** What a bulk request MAY do to each document. */
export const BULK_ACTIONS = ["publish", "unpublish", "delete"] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/** A document a bulk request could not change: its id, the status and the body its own request would answer. */
export type BulkFailure = { id: string; status: number } & ErrorReply["body"];
/** The ids a bulk request changed, in request order, and the ones it could not. */
export type BulkResult = { done: string[]; failed: BulkFailure[] };

/** The most ids one bulk request takes. */
export const MAX_BULK_IDS = 100;

const body = z.object({
  action: z.enum(BULK_ACTIONS),
  ids: z.array(z.string()).min(1).max(MAX_BULK_IDS),
  locale: z.string().optional(),
  allowBrokenLinks: z.boolean().optional(),
});

/**
 * `POST /collections/:name/bulk` with `{ action, ids, locale?, allowBrokenLinks? }`: publishes, unpublishes or deletes
 * each document through the local API, one after another, each in its own operation. One that fails does not stop the
 * others. A repeated id runs once.
 * @returns 200 with a {@link BulkResult}. A missing document fails with 404, as its own request would; `delete` of a
 * missing document is done. An invalid body answers 400.
 */
export function bulkEndpoint(core: Core) {
  return new Hono<Env>().post("/collections/:name/bulk", async (c) => {
    const { name } = collectionOf(core.schema.collections, c.req.param("name"));
    const { action, ids, locale, allowBrokenLinks } = validateInput(body, await parseBody(c.req));
    const cms = c.var.cms;

    const result: BulkResult = { done: [], failed: [] };
    for (const id of new Set(ids)) {
      try {
        if (action === "delete") await cms.delete(name, id, { allowBrokenLinks });
        else if (!(await cms[action](name, id, { locale }))) throw notFound();
        result.done.push(id);
      } catch (error) {
        const { status, body } = await errorReply(core, error, c.req.raw);
        result.failed.push({ id, status, ...body });
      }
    }
    return c.json(result);
  });
}
