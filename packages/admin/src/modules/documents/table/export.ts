import { client } from "@/shared/api";
import { buildCsv, downloadCsv } from "@/modules/documents/table/csv";
import type { Collection } from "@core/schema";
import { cellText, populateFor, rawCell } from "./cells";
import type { TableColumn } from "./columns";
import type { Doc } from "@/modules/documents/fields/fields";

type Read = {
  where?: object;
  sort?: string;
  populate: object;
  locale?: string;
  fallback?: boolean;
};

const PAGE = 200;

/** Reads every document that matches `read`, in pages of {@link PAGE}. Calls `onProgress` after the count and each page. */
async function readAll(
  name: string,
  read: Read,
  onProgress?: (read: number, total: number) => void,
): Promise<Doc[]> {
  const { where, locale, fallback } = read;
  const total = await client.count(name, { where, ...(locale && { locale, fallback }) } as never);
  const docs: Doc[] = [];
  onProgress?.(0, total);
  for (let offset = 0; ; offset += PAGE) {
    const page = (await client.find(name, { ...read, limit: PAGE, offset } as never)) as Doc[];
    docs.push(...page);
    onProgress?.(docs.length, total);
    if (page.length < PAGE) return docs;
  }
}

/** The rows of a CSV: `headers`, then one row for each document. `raw` writes stored values instead of labels. */
export function csvRows(
  columns: readonly TableColumn[],
  headers: readonly string[],
  docs: readonly Doc[],
  labels: { published: string; draft: string },
  raw = false,
) {
  const cell = (column: TableColumn, doc: Doc) =>
    raw ? rawCell(column, doc) : cellText(column, doc, labels);
  return [headers, ...docs.map((doc) => columns.map((c) => cell(c, doc)))];
}

/** Which rows an export holds: all that match the search and filters, the page on show or the selected rows. */
export type ExportScope = "all" | "page" | "selected";

/** What the editor picks for an export. `locale` is missing for a collection without languages. */
export type ExportChoice = {
  scope: ExportScope;
  fields: "visible" | "all";
  values: "display" | "raw";
  locale?: string;
  separator: string;
};

/**
 * Downloads documents as a CSV file, with one column for each of `columns`, separated by `separator` (default:
 * comma). A `query` with a `limit` reads that one page, else every matching document is read. `ids` keeps only those
 * documents, in that order. A localized collection exports `locale`, with fallback. `raw` writes stored values and ids instead of
 * labels and titles.
 */
export async function exportCsv(options: {
  name: string;
  collection: Pick<Collection, "localized">;
  columns: readonly TableColumn[];
  headers: readonly string[];
  labels: { published: string; draft: string };
  query?: { where?: object; sort?: string; limit?: number; offset?: number };
  ids?: readonly string[];
  locale?: string;
  raw?: boolean;
  separator?: string;
  onProgress?: (read: number, total: number) => void;
}) {
  const { name, collection, columns, headers, labels, query = {}, ids, locale, raw } = options;
  const read = {
    ...query,
    populate: raw ? {} : populateFor(columns),
    ...(collection.localized && locale && { locale, fallback: true }),
  };

  const docs = query.limit
    ? ((await client.find(name, read as never)) as Doc[])
    : await readAll(name, read, options.onProgress);
  const rows = ids ? ids.flatMap((id) => docs.find((doc) => doc.id === id) ?? []) : docs;

  const date = new Date().toISOString().slice(0, 10);
  const csv = buildCsv(csvRows(columns, headers, rows, labels, raw), options.separator);
  downloadCsv(`${name}-${date}.csv`, csv);
}
