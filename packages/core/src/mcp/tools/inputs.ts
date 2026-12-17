import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { readOptions } from "../../http/query/read-options.ts";
import { SCHEDULE_ACTIONS } from "../../schedule/types.ts";
import type { Fields } from "../../schema/index.ts";
import type { ToolContext } from "./types.ts";

/** The read inputs every read tool takes, in the string forms of the HTTP API. */
export const readInput = {
  select: z.string().optional().describe('Field paths to return, like "title,seo.title".'),
  populate: z
    .string()
    .optional()
    .describe(
      'Relation paths to load, like "author". Without populate and depth, a relation is its id.',
    ),
  depth: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("How many levels of relations to load. Default: 0, so a relation is its id."),
  locale: z.string().optional().describe("The locale to read. Default: the default locale."),
  draft: z.boolean().optional().describe("Read drafts instead of published content."),
};

/** The fields of a write, as `unknown` values that the local API validates. */
export const dataInput = z
  .record(z.string(), z.unknown())
  .describe("The fields to write, as get_schema describes them.");

/** The options every write tool takes. */
export const writeInput = {
  draft: z.boolean().optional().describe("Save a draft instead of publishing."),
  locale: z.string().optional().describe("The locale to write. Default: the default locale."),
};

/**
 * The inputs of a schedule tool. `at` MUST carry its offset: a local time would be read in the server's time zone.
 */
export const scheduleInput = {
  action: z.enum(SCHEDULE_ACTIONS),
  at: z.iso
    .datetime({ offset: true })
    .describe(
      'When, with the time zone offset, like "2027-01-01T09:00:00+01:00". Ask the user for their time zone if you do not know it.',
    ),
  locale: writeInput.locale,
};

/** What a schedule tool tells the agent about the lock that `requireUnscheduled()` puts on the draft. */
export const SCHEDULED_DRAFT =
  "Until a scheduled publish runs, its draft cannot change. Only the user can cancel it, in the admin.";

export type ReadInput = {
  select?: string;
  populate?: string;
  depth?: number;
  locale?: string;
  permalink?: string;
};

/**
 * The options of a local read, through the parser of the read endpoints, so names and depth limits are checked in
 * one place. Without `populate` and `depth`, the depth is 0: a relation reads as its id, the shape a write takes. Rich
 * text reads as JSON for the same reason.
 * @throws {HTTPException} 400 with the parser's message.
 */
export function readsOf(
  { schema, populate }: ToolContext,
  fields: Fields,
  meta: readonly string[] | false,
  input: ReadInput,
) {
  const depth = input.depth ?? (input.populate === undefined ? 0 : undefined);
  const read = readOptions(
    schema.collections ?? {},
    populate,
    fields,
    { ...input, depth: depth === undefined ? undefined : String(depth), richtext: "json" },
    meta,
  );
  if (typeof read === "string") throw new HTTPException(400, { message: read });
  return read;
}

/** The caller's API, on drafts with `draft`. */
export const apiOf = ({ cms }: ToolContext, draft?: boolean) => (draft ? cms.withDrafts() : cms);
