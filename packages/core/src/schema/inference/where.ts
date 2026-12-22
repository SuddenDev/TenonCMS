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
 * matches the `hasDraft` a read returns. `O` adds `custom` for an orderable collection: `null` matches the documents no
 * reorder has placed yet. Without `O` no empty member joins in, which would turn off the checks for unknown keys.
 */
export type WhereOf<F extends Fields, O extends string = never> = {
  [K in FilterKey<F>]?: FilterValue<F[K]>;
} & {
  [K in "createdBy" | "updatedBy"]?: string | null | FilterOperators<string>;
} & { [K in TimeKey]?: string | null | Omit<FilterOperators<string, "range">, "in" | "notIn"> } & {
  hasDraft?: boolean | { eq?: boolean; ne?: boolean };
} & ([O] extends [never] ? unknown : { [K in O]?: null | { eq?: null; ne?: null } });

/** A key that `sort` accepts. `O` adds `custom`, the custom order, for an orderable collection. */
export type SortKey<F extends Fields, O extends string = never> =
  | (FilterKey<F> & string)
  | TimeKey
  | O;

/** `sort`: a key for ascending order, `-key` for descending, or a list of them. */
export type SortOf<F extends Fields, O extends string = never> =
  | SortKey<F, O>
  | `-${SortKey<F, O>}`
  | readonly (SortKey<F, O> | `-${SortKey<F, O>}`)[];

/** The custom order key of a collection: `custom` with `orderable: true` or in an untyped schema, else none. */
export type OrderKey<C> = C extends { orderable: true }
  ? "custom"
  : "orderable" extends keyof C
    ? boolean extends C["orderable" & keyof C]
      ? "custom"
      : never
    : never;

/** The names of the collections with a `nested` option. Any name in an untyped schema. */
export type NestedName<Cs> = string extends keyof Cs
  ? string
  : { [K in keyof Cs]: Cs[K] extends { nested: object } ? K : never }[keyof Cs] & string;

/** The names of the collections with `orderable: true`. Any name in an untyped schema. */
export type OrderableName<Cs> = string extends keyof Cs
  ? string
  : { [K in keyof Cs]: Cs[K] extends { orderable: true } ? K : never }[keyof Cs] & string;
