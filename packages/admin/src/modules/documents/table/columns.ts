import { can } from "@/shared/access";
import type { Collection, Field } from "../../../../../core/src/schema";

/** What a column holds, and so how a cell shows it and which filter it offers. */
export type ColumnKind =
  | "text"
  | "number"
  | "boolean"
  | "date"
  | "datetime"
  | "select"
  | "relation"
  | "media"
  | "link"
  | "other"
  | "status";

/** A column the table MAY show. `field` is missing for `createdAt`, `updatedAt` and `status`. */
export type TableColumn = {
  key: string;
  kind: ColumnKind;
  field?: Field;
  sortable: boolean;
  filterable: boolean;
};

// Values of these fields do not fit a table cell.
const NO_CELL = ["richtext", "blocks", "array", "group", "join"];

const KINDS: Record<string, ColumnKind> = {
  text: "text",
  textarea: "text",
  slug: "text",
  number: "number",
  boolean: "boolean",
  date: "date",
  datetime: "datetime",
  select: "select",
  relation: "relation",
  image: "media",
  file: "media",
  link: "link",
};

/** The kind of a field's column. A `many` field keeps its kind. */
export const columnKind = (field: Field): ColumnKind => KINDS[field.type] ?? "other";

// The core sorts and filters on a field that stores one value. Relations and files hold ids, so a filter by id only.
function describe(key: string, field: Field): TableColumn {
  const kind = columnKind(field);
  const single = !("many" in field && field.many);
  return {
    key,
    kind,
    field,
    sortable: single && ["text", "number", "boolean", "date", "datetime", "select"].includes(kind),
    filterable:
      single &&
      ["text", "number", "boolean", "date", "datetime", "select", "relation"].includes(kind),
  };
}

/**
 * The columns of a collection: its fields the user MAY read, except those that do not fit a cell, then `createdAt`,
 * `updatedAt` and, with drafts, `status`.
 */
export function availableColumns(collection: Pick<Collection, "fields" | "drafts">): TableColumn[] {
  const fields = Object.entries(collection.fields).flatMap(([key, field]) =>
    NO_CELL.includes(field.type) || !can(field, "read") ? [] : [describe(key, field)],
  );
  const meta = (key: string, kind: ColumnKind, filterable = true): TableColumn => ({
    key,
    kind,
    sortable: true,
    filterable,
  });
  return [
    ...fields,
    meta("createdAt", "datetime"),
    meta("updatedAt", "datetime"),
    ...(collection.drafts === false ? [] : [meta("status", "status")]),
  ];
}

/** Every column that fits a cell, with the `id` first: the columns of an export of all fields. */
export const allColumns = (collection: Pick<Collection, "fields" | "drafts">): TableColumn[] => [
  { key: "id", kind: "text", sortable: false, filterable: false },
  ...availableColumns(collection),
];

/** The keys of the columns a collection shows until the editor picks others: its `columns`, then `status`. */
export function defaultColumns(
  collection: Pick<Collection, "columns" | "drafts">,
  available: readonly TableColumn[],
): string[] {
  const keys = [...(collection.columns ?? []), ...(collection.drafts === false ? [] : ["status"])];
  return keys.filter((key) => available.some((c) => c.key === key));
}

/**
 * The columns to show from what the browser stored: known keys in the stored order. Anything else, or nothing,
 * gives `defaults`.
 */
export function visibleColumns(
  stored: unknown,
  available: readonly TableColumn[],
  defaults: readonly string[],
): TableColumn[] {
  const keys = Array.isArray(stored) ? stored : [];
  const picked = [...new Set(keys)].flatMap((key) => available.find((c) => c.key === key) ?? []);
  const columns = picked.length
    ? picked
    : defaults.flatMap((k) => available.find((c) => c.key === k) ?? []);
  return columns.length ? columns : available.slice(0, 1);
}
