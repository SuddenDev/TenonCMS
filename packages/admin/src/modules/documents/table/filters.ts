import type { ColumnKind } from "./columns";

/** The comparisons a filter offers. `on`, `after` and `before` are for days. */
export type FilterOp =
  | "contains"
  | "in"
  | "notIn"
  | "eq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "on"
  | "after"
  | "before";

/** A condition on one column. `value` has one entry, except for `in` and `notIn`, which have one per choice. */
export type TableFilter = { key: string; op: FilterOp; value: string[] };

/**
 * The comparisons per kind of column. The first one is the default. A yes or no and the status take one choice:
 * `published`, `draft` or `changed`.
 */
export const OPS: Record<ColumnKind, FilterOp[]> = {
  text: ["contains"],
  number: ["eq", "gt", "gte", "lt", "lte"],
  boolean: ["eq"],
  date: ["on", "after", "before"],
  datetime: ["on", "after", "before"],
  select: ["in", "notIn"],
  relation: ["in", "notIn"],
  status: ["eq"],
  media: [],
  link: [],
  other: [],
};

export const isListOp = (op: FilterOp) => op === "in" || op === "notIn";

/**
 * `filters` with `filter`. It takes the place of `old`, the filter it edits, or goes last. A filter on the same column
 * with the same comparison goes, so each pair stays once.
 */
export function putFilter(filters: readonly TableFilter[], filter: TableFilter, old?: TableFilter) {
  const next = old ? filters.map((f) => (f === old ? filter : f)) : [...filters, filter];
  return next.filter((f) => f === filter || f.key !== filter.key || f.op !== filter.op);
}
