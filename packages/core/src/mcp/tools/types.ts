import type { z } from "zod";
import type { LocalApi } from "../../cms/api/local-api.ts";
import type { Core } from "../../cms/runtime/types.ts";
import type { McpToolName } from "../tool-access.ts";
import type { UploadSteps } from "../upload-steps.ts";

/** What a tool works with. It holds no request and no headers, so a tool cannot depend on how the caller signed in. */
export type ToolContext = {
  /** The local API of the caller. Its access rules apply. */
  cms: LocalApi;
  schema: Core["schema"];
  /** The locales and their URL prefixes, for the `permalink` of a written document. */
  localization: Core["localization"];
  /** The depth limits of reads, for `readOptions()`. */
  populate: Core["populate"];
  /** The `/schema` JSON for the caller, permissions included. */
  schemaJson: () => Promise<Record<string, unknown>>;
  /** The upload steps of the caller. Missing without a media library. */
  uploads?: UploadSteps;
};

export type McpTool<I extends z.ZodObject = z.ZodObject> = {
  name: McpToolName;
  description: string;
  input: I;
  /**
   * `readOnlyHint: true` for a read. A write is destructive unless `destructiveHint` is `false`. `openWorldHint: true`
   * for a tool that reaches other sites.
   */
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean };
  /** The tool's `_meta`, for a field one client reads. */
  meta?: Record<string, unknown>;
  /** @throws The errors of the local API, which the endpoint turns into a tool error. */
  run: (context: ToolContext, input: z.infer<I>) => Promise<unknown>;
};

/** Types `run`'s input from `input`. */
export const defineTool = <I extends z.ZodObject>(tool: McpTool<I>) => tool as unknown as McpTool;
