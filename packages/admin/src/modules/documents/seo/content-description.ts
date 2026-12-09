import type { Fields } from "../../../../../core/src/schema";
import { itemFields } from "../../../../../core/src/schema/traversal/item-fields";

type Node = { type?: string; text?: string; content?: Node[] };

/**
 * A description from the document's own text: the paragraphs of rich text fields and the text areas, in field order,
 * also inside groups, arrays and blocks. Headings, text fields and the SEO group are left out.
 * @returns The text cut at a word boundary to at most `max` characters, or `""` for a document without text.
 */
export function contentDescription(fields: Fields, data: Record<string, unknown>, max: number) {
  const parts: string[] = [];
  collect(fields, data, parts, max);
  return shorten(parts.join(" ").replace(/\s+/g, " ").trim(), max);
}

// Stops once the parts are long enough.
function collect(fields: Fields, data: Record<string, unknown>, parts: string[], max: number) {
  for (const [key, field] of Object.entries(fields)) {
    if (parts.join(" ").length > max) return;
    const value = data[key];

    if (field.type === "textarea" && typeof value === "string") parts.push(value);
    else if (field.type === "richtext" && value && typeof value === "object")
      paragraphs(value as Node, parts);
    else if (field.type === "group" && field.editor !== "seo" && isRecord(value))
      collect(field.fields, value, parts, max);
    else if (Array.isArray(value))
      for (const item of value) {
        const inner = itemFields(field, item);
        if (inner) collect(inner, item, parts, max);
      }
  }
}

function paragraphs(node: Node, parts: string[]) {
  if (node.type === "heading") return;
  if (node.type === "paragraph") parts.push(textOf(node));
  else for (const child of node.content ?? []) paragraphs(child, parts);
}

function textOf(node: Node): string {
  if (node.type === "hardBreak") return " ";
  return node.text ?? (node.content ?? []).map(textOf).join("");
}

function shorten(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "") + "…";
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
