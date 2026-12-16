import { z } from "zod";
import { defineTool } from "./types.ts";

// What only the admin UI reads.
const ADMIN_KEYS = ["admin", "roles", "email", "jobs", "mcp", "richtext"];
const ADMIN_COLLECTION_KEYS = ["view", "columns"];

const without = (value: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));

export const getSchemaTool = defineTool({
  name: "get_schema",
  description:
    "Returns the content model: collections, globals, fields, blocks and locales, and what you may do with each (access). Call it first, and again after the schema changed.",
  input: z.object({}),
  annotations: { readOnlyHint: true },
  run: async ({ schemaJson }) => {
    const json = without(await schemaJson(), ADMIN_KEYS);
    const collections = (json.collections ?? {}) as Record<string, Record<string, unknown>>;
    return {
      ...json,
      collections: Object.fromEntries(
        Object.entries(collections).map(([name, entry]) => [
          name,
          without(entry, ADMIN_COLLECTION_KEYS),
        ]),
      ),
    };
  },
});
