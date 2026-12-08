import { HTTPException } from "hono/http-exception";
import type { Collection, Global } from "../../schema/index.ts";
import type { ToolContext } from "./types.ts";

const unknown = (kind: string, name: string) =>
  new HTTPException(404, {
    message: `Unknown ${kind} "${name}". Call get_schema for the names.`,
  });

/**
 * The collection of a tool call.
 * @throws {HTTPException} 404 with a message for the agent. The local API's own check throws a plain `Error`.
 */
export function requireCollection({ schema }: ToolContext, name: string): Collection {
  const collections = schema.collections ?? {};
  if (!Object.hasOwn(collections, name)) throw unknown("collection", name);
  return collections[name]!;
}

/** The global of a tool call. See {@link requireCollection}. */
export function requireGlobal({ schema }: ToolContext, name: string): Global {
  const globals = schema.globals ?? {};
  if (!Object.hasOwn(globals, name)) throw unknown("global", name);
  return globals[name]!;
}

/**
 * The error for a document that does not exist, or that the caller MUST NOT see.
 * @param publishedOnly The read did not see drafts. The message then points to `draft: true`.
 */
export const missingDocument = (collection: string, id: string, publishedOnly = false) =>
  new HTTPException(404, {
    message: `No document "${id}" in "${collection}".${publishedOnly ? " A document that exists only as a draft shows with draft: true." : ""}`,
  });
