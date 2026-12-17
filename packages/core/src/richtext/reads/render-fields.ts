import { consola } from "consola";
import type { Core, Inner } from "../../cms/runtime/types.ts";
import type { Collection, Fields } from "../../schema/index.ts";
import { isObject } from "../../schema/condition.ts";
import { innerFields } from "../../schema/traversal/inner-fields.ts";
import { itemFields } from "../../schema/traversal/item-fields.ts";
import { mapValue } from "../../schema/traversal/map-value.ts";
import type { RichtextDocument } from "../config/types.ts";
import { resolveRichtext } from "./resolve-richtext.ts";

type Docs = Record<string, any>[];

/**
 * Replaces the rich text JSON in `docs` with HTML, also inside groups, arrays, blocks and populated documents. Links
 * and images that population left out are resolved first, because HTML without their URLs is of no use.
 *
 * A value that cannot render, such as one with a node of an extension that is gone, becomes `""` and logs an error,
 * so it does not fail the whole read.
 * @param resolved The values that population resolved already.
 * @returns Copies of the documents. Without rich text, `docs`.
 */
export async function renderRichtextFields(
  core: Core,
  s: Inner,
  fields: Fields,
  docs: Docs,
  resolved: WeakSet<RichtextDocument>,
): Promise<Docs> {
  const { collections } = core.schema;
  const values = new Set<RichtextDocument>();
  for (const doc of docs) mapRichtext(collections, fields, doc, (value) => values.add(value));
  if (!values.size) return docs;

  await resolveRichtext(
    core,
    s,
    [...values].filter((value) => !resolved.has(value)),
  );

  // Loaded on the first use, so a start does not pay for the renderer.
  const { renderRichtext } = await import("../runtime/render.ts");
  const extensions = Object.fromEntries(
    Object.entries(core.richtext).map(([name, { schema }]) => [name, [schema].flat()]),
  );
  const html = new Map<RichtextDocument, string>();
  for (const value of values)
    try {
      html.set(value, renderRichtext(value, extensions));
    } catch (error) {
      consola.withTag("tenon").error("A rich text value cannot render as HTML:", error);
      html.set(value, "");
    }

  return docs.map((doc) => mapRichtext(collections, fields, doc, (value) => html.get(value)));
}

/** A copy of `doc` with `fn` applied to each rich text document, at every level. */
function mapRichtext(
  collections: Record<string, Collection>,
  fields: Fields,
  doc: Record<string, any>,
  fn: (value: RichtextDocument) => unknown,
): Record<string, any> {
  const out = { ...doc };

  for (const [key, field] of Object.entries(fields)) {
    if (!Object.hasOwn(doc, key)) continue;

    if (field.type === "richtext") {
      if (isObject(doc[key])) out[key] = fn(doc[key] as RichtextDocument);
      continue;
    }
    out[key] = mapValue(doc[key], (item) => {
      const inner =
        field.type === "blocks" ? itemFields(field, item) : innerFields(collections, field);
      return inner ? mapRichtext(collections, inner, item, fn) : item;
    });
  }

  return out;
}
