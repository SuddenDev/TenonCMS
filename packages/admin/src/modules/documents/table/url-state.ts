import type { LocationQuery, LocationQueryRaw } from "vue-router";
import type { TableColumn } from "./columns";
import { OPS, type FilterOp, type TableFilter } from "./filters";

/** What the URL holds of the table: the order, the search, the page and the filters. */
export type TableState = {
  /** `key` or `-key`. `undefined` is the default order. */
  sort?: string;
  q: string;
  page: number;
  filters: TableFilter[];
};

const KEYS = ["sort", "q", "page", "f"] as const;
const ALL_OPS = new Set<string>(Object.values(OPS).flat());

const first = (value: LocationQuery[string]) => (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * Reads the table state from a route query. A sort or filter on a column the table cannot sort or filter by, a
 * comparison the column does not offer and a malformed entry are left out. The custom order `custom` stays only for an
 * `orderable` collection.
 */
export function readState(
  query: LocationQuery,
  columns: readonly TableColumn[],
  orderable = false,
): TableState {
  const sort = first(query.sort);
  const sortKey = sort.replace(/^-/, "");
  const page = Number.parseInt(first(query.page), 10);
  const raw = [query.f ?? []].flat();

  const filters = raw.flatMap((entry): TableFilter[] => {
    const [key, op, ...rest] = (entry ?? "").split(":");
    const column = columns.find((c) => c.key === key);
    if (!column?.filterable || !ALL_OPS.has(op ?? "")) return [];
    if (!OPS[column.kind].includes(op as FilterOp)) return [];
    const value = rest.join(":").split(",").filter(Boolean).map(decodeURIComponent);
    return value.length ? [{ key: key!, op: op as FilterOp, value }] : [];
  });

  return {
    sort:
      (orderable && sortKey === "custom") || columns.some((c) => c.sortable && c.key === sortKey)
        ? sort
        : undefined,
    q: first(query.q),
    page: page > 0 ? page : 1,
    filters,
  };
}

/**
 * The route query for `state`. Keys the table does not own, like `ref` or `locale`, stay as they are. Defaults leave
 * no key.
 */
export function writeState(query: LocationQuery, state: TableState): LocationQueryRaw {
  const rest = Object.fromEntries(
    Object.entries(query).filter(([k]) => !KEYS.includes(k as never)),
  );
  return {
    ...rest,
    ...(state.sort && { sort: state.sort }),
    ...(state.q && { q: state.q }),
    ...(state.page > 1 && { page: String(state.page) }),
    ...(state.filters.length && {
      f: state.filters.map((f) => `${f.key}:${f.op}:${f.value.map(encodeURIComponent).join(",")}`),
    }),
  };
}
