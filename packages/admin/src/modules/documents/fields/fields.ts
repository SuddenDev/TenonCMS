import { can } from "@/shared/access";
import { toRaw } from "vue";
import { matchCondition } from "@core/schema/condition";
import { itemFields } from "@core/schema/traversal/item-fields";
import type { Collection, Field, Fields } from "@core/schema";

/** Field shown as a document's title in lists and page titles. */
export function titleField(collection: Pick<Collection, "titleField" | "fields">) {
  return (
    collection.titleField ??
    Object.keys(collection.fields).find(
      (k) =>
        !["group", "array", "blocks", "join", "richtext", "link"].includes(
          collection.fields[k].type,
        ),
    ) ??
    ""
  );
}

/** A stored document, as a read returns it. */
export type Doc = Record<string, any>;

/** The title of a document of `collection`, or `""` without one. */
export const documentTitle = (
  doc: Doc | null | undefined,
  collection: Pick<Collection, "titleField" | "fields">,
): string => String(doc?.[titleField(collection)] || "");

/** A group value is empty when every value is null, '', false, [] or an empty group. */
export function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined || value === "" || value === false) return true;
  return typeof value === "object" && Object.values(value).every(isEmpty);
}

/** Whether a field applies, by its `condition`. `root` is the whole form data, `sibling` the object that holds the field. */
export function active(field: Field, root: unknown, sibling: unknown) {
  return !field.condition || matchCondition(field.condition, root, sibling);
}

/**
 * Shapes form data for the inputs and for the payload.
 * - Groups always render as objects, so their inputs have a model to bind to.
 * - On save, an optional group with only empty values becomes null, so its required children do not apply.
 * - Empty strings become null, so cleared optional fields pass validation.
 * - Joins are not stored, so they stay out of the form data.
 * - Arrays and blocks are lists of items. Each item keeps its `id` (a missing one is created) and its fields follow the same rules.
 *   A block item also keeps its `blockType`; an item of an unknown block stays as it is.
 * - `fill`: use defaults for missing values. Like on the server, children of an optional group get them only when the group has a value.
 * - On save, a field whose condition is false becomes null. Conditions read the form data as it is, so '' and null count the same.
 * - On save, a field the user MAY NOT read is left out: its value is not in the form, so `null` would replace it.
 */
export function normalize(
  fields: Fields,
  value: Record<string, any> | null | undefined,
  save = false,
  fill = false,
  root: unknown = value,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).flatMap(([k, f]) => {
      if (f.type === "join") return [];
      if (save && !can(f, "read")) return [];
      if (save && !active(f, root, value)) return [[k, null]];

      const v = value?.[k] === undefined && fill ? structuredClone(toRaw(f.default)) : value?.[k];

      if (f.type === "group") {
        const g = normalize(f.fields, v, save, fill && (f.required || v != null), root);
        return [[k, save && !f.required && isEmpty(g) ? null : g]];
      }

      if (f.type === "array" || f.type === "blocks") {
        const items = (Array.isArray(v) ? v : []).flatMap((item) => {
          if (typeof item !== "object" || item === null) return [];

          const id = item.id ?? crypto.randomUUID();
          const inner = itemFields(f, item);

          // An unknown block has no fields to shape: keep its data.
          if (!inner) return [{ ...item, id }];
          return [
            {
              id,
              ...(f.type === "blocks" && { blockType: item.blockType }),
              ...normalize(inner, item, save, fill, root),
            },
          ];
        });
        return [[k, items]];
      }

      if (f.type === "boolean") return [[k, v ?? false]];
      if ("many" in f && f.many) return [[k, v ?? []]];
      return [[k, v === "" || v === undefined ? null : v]];
    }),
  );
}
