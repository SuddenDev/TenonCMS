// Excel opens a CSV as UTF-8 only with a byte order mark.
const BOM = "﻿";

/**
 * The character between the fields of a CSV: `value` if it is one character other than a quote or a line break, else
 * the comma. Excel in many European locales expects `;`.
 */
export const csvSeparator = (value: unknown): string =>
  typeof value === "string" && value.length === 1 && !/["\r\n]/.test(value) ? value : ",";

/**
 * One CSV field, quoted as RFC 4180 asks when it holds `separator`, a quote or a line break. A text that starts with
 * `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`, so a spreadsheet does not run it as a formula.
 * Numbers keep their sign.
 */
export function csvCell(value: unknown, separator = ","): string {
  let cell = value == null ? "" : String(value);
  if (typeof value !== "number" && /^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`;
  return /["\r\n]/.test(cell) || cell.includes(separator)
    ? `"${cell.replaceAll('"', '""')}"`
    : cell;
}

/** The text of a CSV file with a byte order mark and CRLF line ends. `separator` goes through {@link csvSeparator}. */
export function buildCsv(rows: readonly (readonly unknown[])[], separator?: string): string {
  const sep = csvSeparator(separator);
  return BOM + rows.map((row) => row.map((v) => csvCell(v, sep)).join(sep)).join("\r\n") + "\r\n";
}

/** Saves `csv` in the browser as `filename`. */
export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  link.click();
  // Firefox and Safari cancel the download when the URL is revoked in the same task.
  setTimeout(() => URL.revokeObjectURL(url));
}
