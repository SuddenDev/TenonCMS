import { z } from "zod";
import { metaKeys } from "../../content/population/validate-select.ts";
import { apiOf, dataInput as data, readInput, readsOf, writeInput as write } from "./inputs.ts";
import { collectionEntry, missingDocument } from "./targets.ts";
import { defineTool } from "./types.ts";

const collection = z.string().describe("The collection's name, from get_schema.");

export const findDocumentsTool = defineTool({
  name: "find_documents",
  description:
    'Lists the documents of a collection that you may read, as { documents }. Page with limit and offset. "media" lists the uploaded files.',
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
    const entry = collectionEntry(context, collection);
    const documents = await apiOf(context, draft).find(collection, {
      where,
      sort: sort?.split(","),
      limit,
      offset,
      ...readsOf(context, entry.fields, metaKeys(entry.localized), read),
    });
    return { documents };
  },
});

export const getDocumentTool = defineTool({
  name: "get_document",
  description: "Returns one document by id.",
  input: z.object({ collection, id: z.string(), ...readInput }),
  annotations: { readOnlyHint: true },
  run: async (context, { collection, id, draft, ...read }) => {
    const entry = collectionEntry(context, collection);
    const options = readsOf(context, entry.fields, metaKeys(entry.localized), read);
    const document = await apiOf(context, draft).findById(collection, id, options);
    if (!document) throw missingDocument(collection, id, !draft);
    return document;
  },
});

export const createDocumentTool = defineTool({
  name: "create_document",
  description:
    "Creates a document and publishes it, or saves it as a draft with draft: true. Returns the stored document.",
  input: z.object({ collection, data, ...write }),
  annotations: { readOnlyHint: false, destructiveHint: false },
  run: async (context, { collection, data, draft, locale }) => {
    collectionEntry(context, collection);
    return context.cms.create(collection, data, { draft, locale });
  },
});

export const updateDocumentTool = defineTool({
  name: "update_document",
  description:
    "Replaces each top-level field you send and keeps the others. null clears a field. A group, a list or a block array is replaced as a whole, so read the document first and send the full value.",
  input: z.object({ collection, id: z.string(), data, ...write }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id, data, draft, locale }) => {
    collectionEntry(context, collection);
    const document = await context.cms.update(collection, id, data, { draft, locale });
    if (!document) throw missingDocument(collection, id);
    return document;
  },
});

export const publishDocumentTool = defineTool({
  name: "publish_document",
  description: "Publishes the draft of a document, so visitors see it.",
  input: z.object({ collection, id: z.string(), locale: write.locale }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id, locale }) => {
    collectionEntry(context, collection);
    const document = await context.cms.publish(collection, id, { locale });
    if (!document) throw missingDocument(collection, id);
    return document;
  },
});

export const unpublishDocumentTool = defineTool({
  name: "unpublish_document",
  description: "Takes a document offline. Its content stays as a draft.",
  input: z.object({ collection, id: z.string(), locale: write.locale }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id, locale }) => {
    collectionEntry(context, collection);
    const document = await context.cms.unpublish(collection, id, { locale });
    if (!document) throw missingDocument(collection, id);
    return document;
  },
});

export const deleteDocumentTool = defineTool({
  name: "delete_document",
  description:
    "Deletes a document for good. A document that others link to is refused, with the list of those documents.",
  input: z.object({ collection, id: z.string() }),
  annotations: { readOnlyHint: false },
  run: async (context, { collection, id }) => {
    collectionEntry(context, collection);
    await context.cms.delete(collection, id);
    return { deleted: id };
  },
});
