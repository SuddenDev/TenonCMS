import type { Collection } from "./types.ts";

// Field types a table cell cannot show.
const NO_CELL = ["richtext", "blocks", "array", "group", "join"];
const META_COLUMNS = ["createdAt", "updatedAt"];

/**
 * Checks the `columns` of a collection.
 * @throws {Error} For a key that is not a top-level field, `createdAt` or `updatedAt`, and for a field that a table cell
 * cannot show: rich text, blocks, arrays, groups and joins.
 */
export function checkColumns(name: string, { columns = [], fields }: Collection) {
  for (const key of columns) {
    if (META_COLUMNS.includes(key)) continue;
    if (!Object.hasOwn(fields, key))
      throw new Error(`tenoncms: "${name}" lists unknown column "${key}"`);
    const { type } = fields[key];
    if (NO_CELL.includes(type))
      throw new Error(
        `tenoncms: column "${name}.${key}" is a ${type} field, which a table cell cannot show`,
      );
  }
}

/**
 * Checks the `thumbnailField` of a collection.
 * @throws {Error} For a key that is not a top-level image field.
 */
export function checkThumbnailField(name: string, { thumbnailField, fields }: Collection) {
  if (thumbnailField === undefined) return;
  if (!Object.hasOwn(fields, thumbnailField))
    throw new Error(`tenoncms: "${name}" names unknown thumbnail field "${thumbnailField}"`);
  const { type } = fields[thumbnailField];
  if (type !== "image")
    throw new Error(
      `tenoncms: thumbnail field "${name}.${thumbnailField}" is a ${type} field, not an image field`,
    );
}

/**
 * The columns the admin's table shows by default: `columns`, else the title field and `updatedAt`. The title field is
 * `titleField`, else the first field that is not a group, array, blocks, join, rich text or link, as in the admin.
 */
export function tableColumns({ columns, titleField, fields }: Collection): readonly string[] {
  if (columns) return columns;
  const title =
    titleField ?? Object.keys(fields).find((k) => ![...NO_CELL, "link"].includes(fields[k].type));
  return title ? [title, "updatedAt"] : ["updatedAt"];
}
