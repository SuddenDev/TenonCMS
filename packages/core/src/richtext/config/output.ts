import type { RichtextDocument } from "./types.ts";

/** What a read returns for a rich text field: the rendered HTML, or the stored Tiptap JSON. */
export type RichtextOutput = "html" | "json";

/** The value of a rich text field in a read with output `O`. */
export type RichtextRead<O extends RichtextOutput> = { html: string; json: RichtextDocument }[O];

/** The output of the read options `Options`: their `richtext`, else the default of the config. */
export type RichtextOutputOf<Options, Default extends RichtextOutput> = Options extends {
  richtext: infer O extends RichtextOutput;
}
  ? O
  : Default;

/** Whether `value` names an output. */
export const isRichtextOutput = (value: unknown): value is RichtextOutput =>
  value === "html" || value === "json";

/**
 * The output of reads without their own `richtext`, from `richtext.output` of `defineCms()`.
 * @throws For an unknown output.
 */
export function defaultRichtextOutput(output: unknown = "html"): RichtextOutput {
  if (!isRichtextOutput(output))
    throw new Error('tenoncms: `richtext.output` MUST be "html" or "json".');
  return output;
}
