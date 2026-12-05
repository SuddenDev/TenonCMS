import { parseDate } from "@internationalized/date";
import { PAGE_SIZE } from "@/shared/components/data-table/data-table";
import type { TableColumn } from "./columns";
import type { TableFilter } from "./filters";
import type { TableState } from "./url-state";

/** The order the table uses until the editor picks one. */
export const DEFAULT_SORT = "-updatedAt";

/**
 * The order a list of `collection` uses until the editor picks one: the custom order of an orderable collection once it
 * has one (`hasOrder`), else the last edited first.
 */
export const defaultSort = (collection: { orderable?: boolean }, hasOrder = false) =>
  collection.orderable && hasOrder ? "custom" : DEFAULT_SORT;

type Condition = Record<string, unknown>;

// The `where` of each status choice. `changed`: published, with a saved draft.
const STATUS: Record<string, Record<string, Condition | null>> = {
  published: { publishedAt: { ne: null } },
  draft: { publishedAt: null },
  changed: { publishedAt: { ne: null }, hasDraft: { eq: true } },
};

// A date field compares days as they are.
const DATE_OPS: Record<string, string> = { on: "eq", after: "gt", before: "lt" };

// Midnight of `day` (`2026-12-01`) in `timeZone`, as an ISO time. `shift` moves it by whole days.
function startOfDay(day: string, timeZone: string, shift = 0) {
  return parseDate(day).add({ days: shift }).toDate(timeZone).toISOString();
}

function number(value: string | undefined) {
  const n = Number(value);
  return value === undefined || value === "" || Number.isNaN(n) ? undefined : n;
}

// The `where` entry of one filter, or `undefined` for one that filters nothing.
function condition(
  { op, value }: TableFilter,
  { kind }: TableColumn,
  timeZone: string,
): Condition | undefined {
  const [one] = value;
  if (one === undefined) return undefined;

  if (op === "contains") return { contains: one };
  if (op === "in" || op === "notIn") return { [op]: value };

  if (kind === "boolean") return { eq: one === "true" };
  if (kind === "number") {
    const n = number(one);
    return n === undefined ? undefined : { [op]: n };
  }
  if (op === "eq") return { eq: one };

  // A day filter. A date field stores days; a time stores an instant, so a day is a range of instants.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(one)) return undefined;
  if (kind === "date") return { [DATE_OPS[op] ?? op]: one };
  if (op === "on") return { gte: startOfDay(one, timeZone), lt: startOfDay(one, timeZone, 1) };
  return op === "after" ? { gte: startOfDay(one, timeZone, 1) } : { lt: startOfDay(one, timeZone) };
}

/**
 * The `where` of a table state. The search is a case-insensitive `contains` on `titleKey`. `status` becomes conditions
 * on `publishedAt` and `hasDraft`.
 */
export function buildWhere(
  { filters, q }: Pick<TableState, "filters" | "q">,
  columns: readonly TableColumn[],
  titleKey: string | undefined,
  timeZone: string,
): Record<string, Condition | null> {
  const where: Record<string, Condition | null> = {};

  for (const filter of filters) {
    const column = columns.find((c) => c.key === filter.key);
    if (!column) continue;

    if (column.kind === "status") {
      const [choice = ""] = filter.value;
      if (Object.hasOwn(STATUS, choice)) Object.assign(where, STATUS[choice]);
      continue;
    }

    const found = condition(filter, column, timeZone);
    if (found) where[filter.key] = { ...where[filter.key], ...found };
  }

  const search = q.trim();
  if (search && titleKey) where[titleKey] = { ...where[titleKey], contains: search };
  return where;
}

/** The `find` options of a table state: `where`, `sort`, `limit` and `offset`. `fallback` is the order without a sort. */
export function buildQuery(
  state: TableState,
  columns: readonly TableColumn[],
  titleKey: string | undefined,
  timeZone: string,
  pageSize = PAGE_SIZE,
  fallback = DEFAULT_SORT,
) {
  const sort = (state.sort ?? fallback).replace(/^(-?)status$/, "$1publishedAt");
  return {
    where: buildWhere(state, columns, titleKey, timeZone),
    sort,
    limit: pageSize,
    offset: (state.page - 1) * pageSize,
  };
}
