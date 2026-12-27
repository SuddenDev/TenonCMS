import { schema } from "@/shared/api";
import { text } from "@/shared/i18n";
import { titleField } from "@/modules/documents/fields/fields";
import type { TableColumn } from "./columns";

type Doc = Record<string, any>;

/** A value or a list of values, as a list. A missing value is an empty list. */
export function asList(value: unknown): unknown[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

/** The label of each chosen option of a `select` column. An unknown value shows as it is. */
export function selectLabels(column: TableColumn, value: unknown): string[] {
  const options = column.field?.type === "select" ? column.field.options : [];
  return asList(value).map((v) => {
    const option = options.find((o) => (typeof o === "string" ? o : o.value) === v);
    return typeof option === "object" ? (text(option.label) ?? option.value) : String(v);
  });
}

/** The title of a populated document of `collection`. An id that did not populate shows as it is. */
export function relatedTitle(collection: string, doc: unknown): string {
  if (typeof doc !== "object" || doc === null) return String(doc ?? "");
  const target = schema.value.collections?.[collection];
  const d = doc as Doc;
  return String((target && d[titleField(target)]) || d.id || "");
}

/** The populated files of a `media` column. An id that did not populate is left out. */
export const populatedFiles = (value: unknown): Doc[] =>
  asList(value).filter((v): v is Doc => typeof v === "object" && v !== null);

/** The `populate` of a read that shows `columns`: relations and files resolve, everything else stays. */
export const populateFor = (columns: readonly TableColumn[]): Record<string, true> =>
  Object.fromEntries(
    columns
      .filter((c) => c.kind === "relation" || c.kind === "media")
      .map((c) => [c.key, true as const]),
  );

/**
 * The stored value of a cell, for a CSV: a list or an object as JSON, `published` or `draft` for the status. `doc`
 * MUST be read without `populate`, so relations and files hold ids.
 */
export function rawCell(column: TableColumn, doc: Doc): string | number | boolean | null {
  if (column.kind === "status") return doc.publishedAt ? "published" : "draft";
  const value = doc[column.key];
  if (value == null) return null;
  return typeof value === "object" ? JSON.stringify(value) : value;
}

/** The text of a cell, for a CSV: values as stored, with the title of a related document and the label of an option. */
export function cellText(
  column: TableColumn,
  doc: Doc,
  labels: { published: string; draft: string },
): string | number | boolean | null {
  const { field } = column;
  const value = doc[column.key];
  if (column.kind === "status") return doc.publishedAt ? labels.published : labels.draft;
  if (value == null) return null;

  if (column.kind === "select") return selectLabels(column, value).join(", ");
  if (field?.type === "relation")
    return asList(value)
      .map((d) => relatedTitle(field.collection, d))
      .join(", ");
  if (column.kind === "media")
    return populatedFiles(value)
      .map((f) => f.filename ?? f.id)
      .join(", ");
  if (column.kind === "link") return String(value.href ?? value.title ?? "");
  return typeof value === "object" ? JSON.stringify(value) : value;
}
