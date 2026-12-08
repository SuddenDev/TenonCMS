import { z } from "zod";
import { metaKeys } from "../../content/population/validate-select.ts";
import { permalinkUrl } from "../../preview/server/resolve-url.ts";
import type { Collection } from "../../schema/index.ts";
import {
  apiOf,
  dataInput as data,
  readInput,
  readsOf,
  SCHEDULED_DRAFT,
  scheduleInput,
  writeInput as write,
  type ReadInput,
} from "./inputs.ts";
import { missingDocument, requireCollection } from "./targets.ts";
import { defineTool, type ToolContext } from "./types.ts";

const collection = z.string().describe("The collection's name, from get_schema.");

const PERMALINK = "permalink is the path of its page on the site, null without a page.";

export const findDocumentsTool = defineTool({
  name: "find_documents",
  description: `Lists the documents of a collection that you may read, as { documents }. Page with limit and offset. "media" lists the uploaded files. A document's ${PERMALINK}`,
  input: z.object({
    collection,
    where: z
      .record(z.string(), z.unknown())
      .optional()
      .describe('Filters by field, like { "category": "news", "views": { "gte": 10 } }.'),
    sort: z
      .string()
      .optional()
      .describe('Keys to sort by, "-" for descending, like "-publishedAt,title".'),
    limit: z.number().int().min(1).max(100).default(20),
    offset: z.number().int().min(0).optional(),
    ...readInput,
  }),
  annotations: { readOnlyHint: true },
  run: async (context, { collection, where, sort, limit, offset, draft, ...read }) => {
    const entry = requireCollection(context, collection);
    const documents = await apiOf(context, draft).find(collection, {
      where,
      sort: sort?.split(","),
      limit,
      offset,
      ...readsWithPermalink(context, entry, read),
    });
    return { documents };
  },
});

export const getDocumentTool = defineTool({
  name: "get_document",
  description: `Returns one document by id. Its ${PERMALINK}`,
  input: z.object({ collection, id: z.string(), ...readInput }),
  annotations: { readOnlyHint: true },
  run: async (context, { collection, id, draft, ...read }) => {
    const entry = requireCollection(context, collection);
    const options = readsWithPermalink(context, entry, read);
    const document = await apiOf(context, draft).findById(collection, id, options);
    if (!document) throw missingDocument(collection, id, !draft);
    return document;
  },
});

export const createDocumentTool = defineTool({
  name: "create_document",
  description: `Creates a document and publishes it, or saves it as a draft with draft: true. Returns the stored document. Its ${PERMALINK}`,
  input: z.object({ collection, data, ...write }),
  annotations: { readOnlyHint: false, destructiveHint: false },
  run: async (context, { collection, data, draft, locale }) => {
    const entry = requireCollection(context, collection);
    const document = await context.cms.create(collection, data, { draft, locale });
    return withPermalink(context, entry, document, locale);
  },
});

export const updateDocumentTool = defineTool({
  name: "update_document",
  description:
    "Replaces each top-level field you send and keeps the others. null clears a field. A group, a list or a block array is replaced as a whole, so read the document first and send the full value.",
  input: z.object({ collection, id: z.string(), data, ...write }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id, data, draft, locale }) => {
    const entry = requireCollection(context, collection);
    const document = await context.cms.update(collection, id, data, { draft, locale });
    if (!document) throw missingDocument(collection, id);
    return withPermalink(context, entry, document, locale);
  },
});

export const publishDocumentTool = defineTool({
  name: "publish_document",
  description: "Publishes the draft of a document, so visitors see it.",
  input: z.object({ collection, id: z.string(), locale: write.locale }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id, locale }) => {
    const entry = requireCollection(context, collection);
    const document = await context.cms.publish(collection, id, { locale });
    if (!document) throw missingDocument(collection, id);
    return withPermalink(context, entry, document, locale);
  },
});

export const unpublishDocumentTool = defineTool({
  name: "unpublish_document",
  description: "Takes a document offline. Its content stays as a draft.",
  input: z.object({ collection, id: z.string(), locale: write.locale }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id, locale }) => {
    requireCollection(context, collection);
    const document = await context.cms.unpublish(collection, id, { locale });
    if (!document) throw missingDocument(collection, id);
    return document;
  },
});

export const scheduleDocumentTool = defineTool({
  name: "schedule_document",
  description: `Publishes or unpublishes a document at a later time. The collection needs schedule: true in get_schema. A new schedule replaces the queued one of the same action. ${SCHEDULED_DRAFT}`,
  input: z.object({ collection, id: z.string(), ...scheduleInput }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id, action, at, locale }) => {
    requireCollection(context, collection);
    const job = await context.cms.schedule(collection, id, { action, at, locale });
    if (!job) throw missingDocument(collection, id);
    return { jobId: job.id, action, at };
  },
});

export const deleteDocumentTool = defineTool({
  name: "delete_document",
  description:
    "Deletes a document for good. A document that others link to is refused, with the list of those documents.",
  input: z.object({ collection, id: z.string() }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id }) => {
    requireCollection(context, collection);
    await context.cms.delete(collection, id);
    return { deleted: id };
  },
});

/** The options of a document read. Each document it returns carries its `permalink`. */
function readsWithPermalink(context: ToolContext, entry: Collection, read: ReadInput) {
  return readsOf(context, entry.fields, metaKeys(entry.localized), { ...read, permalink: "true" });
}

/**
 * A written document with its `permalink`, as a read with `permalink` returns it: the path of its page in the locale
 * of the write, or `null`.
 */
async function withPermalink(
  { cms, localization }: ToolContext,
  entry: Collection,
  document: Record<string, unknown>,
  locale: string | undefined,
) {
  const where = { locale, localization };
  const permalink = entry.permalink ? await permalinkUrl(entry, document, cms, where) : null;
  return { ...document, permalink };
}
