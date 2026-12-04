/** Rows per page of a data table, unless the editor picks one of `PAGE_SIZES`. */
export const PAGE_SIZE = 50;
export const PAGE_SIZES = [25, 50, 100] as const;

/**
 * The page buttons: every page up to seven, else the first, the last and the pages around the current one, with
 * `"…"` for a gap.
 */
export function pageItems(page: number, pages: number): (number | "…")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const shown = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const sorted = [...shown].sort((a, b) => a - b);
  return sorted.flatMap((p, i) => (i && p - sorted[i - 1]! > 1 ? ["…" as const, p] : [p]));
}

/**
 * The next sort when a header is clicked: ascending, then descending, then the default (`undefined`). A column that is
 * the default already skips the step that would change nothing.
 * @param effective The sort in use, `key` or `-key`.
 */
export function nextSort(effective: string, key: string, fallback: string): string | undefined {
  const desc = `-${key}`;
  const orUndefined = (sort: string) => (sort === fallback ? undefined : sort);
  if (effective === key) return orUndefined(desc);
  if (effective === desc) return fallback === desc ? key : undefined;
  return orUndefined(key);
}
