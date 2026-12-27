import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "../../http/middleware/types.ts";
import type { Core } from "../../cms/runtime/types.ts";
import type { LocalApi } from "../../schema/index.ts";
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
 * others. A repeated id runs once. In a nested collection, parents are published before, and unpublished and deleted after, the documents
 * inside them, so a selection does not block itself.
 * @returns 200 with a {@link BulkResult}. A missing document fails with 404, as its own request would; `delete` of a
 * missing document is done. An invalid body answers 400.
 */
export function bulkEndpoint(core: Core) {
  return new Hono<Env>().post("/collections/:name/bulk", async (c) => {
    const { name } = collectionOf(core.schema.collections, c.req.param("name"));
    const { action, ids, locale, allowBrokenLinks } = validateInput(body, await parseBody(c.req));
    const cms = c.var.cms;

    const unique = [...new Set(ids)];
    const parentKey = core.schema.collections[name].nested?.parent;
    const parentsFirst = parentKey
      ? await sortParentsFirst(cms, name, parentKey, unique, locale)
      : unique;
    const done = new Set<string>();
    const failed = new Map<string, BulkFailure>();
    for (const id of action === "publish" ? parentsFirst : [...parentsFirst].reverse()) {
      try {
        if (action === "delete") await cms.delete(name, id, { allowBrokenLinks });
        else if (!(await cms[action](name, id, { locale }))) throw notFound();
        done.add(id);
      } catch (error) {
        const { status, body } = await errorReply(core, error, c.req.raw);
        failed.set(id, { id, status, ...body });
      }
    }
    const result: BulkResult = {
      done: unique.filter((id) => done.has(id)),
      failed: unique.flatMap((id) => failed.get(id) ?? []),
    };
    return c.json(result);
  });
}

// Orders ids by how many of the others they sit inside, as drafts show it. Ids on the same level keep their order.
async function sortParentsFirst(
  cms: LocalApi,
  collection: string,
  parentKey: string,
  ids: string[],
  locale: string | undefined,
) {
  const drafts = cms.withDrafts();
  const parents = new Map<string, string | null>();
  for (const id of ids) {
    const doc = await drafts
      .findById(collection, id, { populate: false, locale, fallback: true })
      // Without its parent a document keeps its place, and its own operation reports what is wrong.
      .catch(() => undefined);
    if (doc) parents.set(id, doc[parentKey] as string | null);
  }

  // `seen` ends the walk on a stored loop.
  const depth = (id: string) => {
    const seen = new Set<string>();
    for (let at = parents.get(id); at && parents.has(at) && !seen.has(at); at = parents.get(at))
      seen.add(at);
    return seen.size;
  };
  return [...ids].sort((a, b) => depth(a) - depth(b));
}
