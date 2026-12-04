import type { Fields } from "../fields/index.ts";
import type { Keys } from "./common.ts";

/** Field keys that `where` accepts. Rich text, links, sizes, groups, arrays, blocks, joins and `many` relations and selects are not filterable. */
export type FilterKey<F extends Fields> = Exclude<
  keyof F,
  Keys<
    F,
    { type: "group" | "array" | "blocks" | "join" | "richtext" | "link" | "size" } | { many: true }
  >
>;

/** The meta keys that `where` and `sort` accept next to the fields. Their values are ISO times. */
export type TimeKey = "createdAt" | "updatedAt" | "publishedAt";

/**
 * The operators of a `where` value `V`. Several operators MUST all match. `ne` and `notIn` also match an empty field.
 * `contains` (case-insensitive) is for text fields, `gt`, `gte`, `lt` and `lte` for numbers, dates and times.
 */
export type FilterOperators<V, Kind extends "text" | "range" | "plain" = "plain"> = {
  eq?: V | null;
  ne?: V | null;
  in?: readonly V[];
  notIn?: readonly V[];
} & (Kind extends "text" ? { contains?: string } : {}) &
  (Kind extends "range" ? { gt?: V; gte?: V; lt?: V; lte?: V } : {});

/** The `where` value of field `F`: a value to match, `null` for an empty field, or {@link FilterOperators}. */
type FilterValue<F> = F extends { type: "number" }
  ? number | null | FilterOperators<number, "range">
  : F extends { type: "date" | "datetime" }
    ? string | null | FilterOperators<string, "range">
    : F extends { type: "boolean" }
      ? boolean | null | Pick<FilterOperators<boolean>, "eq" | "ne">
      : F extends { type: "text" | "textarea" | "slug" }
        ? string | null | FilterOperators<string, "text">
        : string | null | FilterOperators<string>;

/**
 * The `where` of a read: filters on fields, the user ids `createdBy` and `updatedBy`, the times and `hasDraft`, which
 * matches the `hasDraft` a read returns.
 */
export type WhereOf<F extends Fields> = { [K in FilterKey<F>]?: FilterValue<F[K]> } & {
  [K in "createdBy" | "updatedBy"]?: string | null | FilterOperators<string>;
} & { [K in TimeKey]?: string | null | Omit<FilterOperators<string, "range">, "in" | "notIn"> } & {
  hasDraft?: boolean | { eq?: boolean; ne?: boolean };
};

/** A key that `sort` accepts. */
export type SortKey<F extends Fields> = (FilterKey<F> & string) | TimeKey;

/** `sort`: a key for ascending order, `-key` for descending, or a list of them. */
export type SortOf<F extends Fields> =
  | SortKey<F>
  | `-${SortKey<F>}`
  | readonly (SortKey<F> | `-${SortKey<F>}`)[];
