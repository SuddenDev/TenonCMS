import type { Fields } from "../fields/index.ts";
import type { FieldsOf, Keys } from "./common.ts";
import type { SortOf, WhereOf } from "./where.ts";
import type { RichtextOutput } from "../../richtext/config/output.ts";
import type { Next, Off, Sub, Wide } from "./read.ts";

/** The populate spec of `Options`: `populate: false`, a populate object, `depth`, or the default depth. */
export type PopulateOf<Options, DefaultDepth extends number> = Options extends {
  populate: false;
}
  ? false
  : Options extends { populate: infer Spec extends object }
    ? Spec
    : Options extends { depth: infer Depth extends number }
      ? Depth
      : DefaultDepth;

/** The select spec of `Options`. `true` selects everything. */
export type SelectOf<Options> = Options extends { select: infer Spec extends object } ? Spec : true;

/**
 * Paths a `populate` object may name: groups, arrays, blocks by block name, relations and joins, nested along their
 * targets. Images and files are leaves.
 */
type PopulateField<Collections, FieldType> = FieldType extends {
  type: "group" | "array";
  fields: infer Group extends Fields;
}
  ? true | Populate<Collections, Group>
  : FieldType extends {
        type: "blocks";
        blocks: infer Blocks extends Record<string, { fields: Fields }>;
      }
    ? true | { [K in keyof Blocks]?: true | Populate<Collections, Blocks[K]["fields"]> }
    : FieldType extends { collection: infer Collection }
      ? true | Populate<Collections, FieldsOf<Collections, Collection>>
      : true;

/** The keys a `populate` object may name at each level. */
export type Populate<Collections, F extends Fields> = {
  [
    K in Keys<F, { type: "group" | "array" | "blocks" | "relation" | "join" | "image" | "file" }>
  ]?: PopulateField<Collections, F[K]>;
};

/** {@link Populate}, or a plain record for an untyped schema. */
export type PopulateArg<Collections, F extends Fields> =
  Wide<Collections> extends true ? Record<string, unknown> : Populate<Collections, F>;

type SelectGroup<Collections, Group extends Fields, Spec> =
  | true
  | Select<Collections, Group, Spec extends true ? 1 : Spec, false>;
/** Each block selects like a group, with the populate spec of its block name. */
type SelectBlocks<Collections, Blocks extends Record<string, { fields: Fields }>, Spec> =
  | true
  | {
      [K in keyof Blocks]?: SelectGroup<
        Collections,
        Blocks[K]["fields"],
        Sub<Spec extends true ? 1 : Spec, K>
      >;
    };
type SelectRelation<Collections, Collection, Spec> =
  Off<Spec> extends true
    ? true
    : true | Select<Collections, FieldsOf<Collections, Collection>, Next<Spec>>;
type SelectJoin<Collections, Collection, PopulateSpec, Key, Spec> = PopulateSpec extends object
  ? Key extends keyof PopulateSpec
    ? true | Select<Collections, FieldsOf<Collections, Collection>, Next<Spec>>
    : true
  : number extends PopulateSpec
    ? true | Select<Collections, FieldsOf<Collections, Collection>, Next<Spec>>
    : true;

type SelectField<Collections, FieldType, PopulateSpec, Key> = FieldType extends {
  type: "group" | "array";
  fields: infer Group extends Fields;
}
  ? SelectGroup<Collections, Group, Sub<PopulateSpec, Key>>
  : FieldType extends {
        type: "blocks";
        blocks: infer Blocks extends Record<string, { fields: Fields }>;
      }
    ? SelectBlocks<Collections, Blocks, Sub<PopulateSpec, Key>>
    : FieldType extends { type: "relation"; collection: infer Collection }
      ? SelectRelation<Collections, Collection, Sub<PopulateSpec, Key>>
      : FieldType extends { type: "join"; collection: infer Collection }
        ? SelectJoin<Collections, Collection, PopulateSpec, Key, Sub<PopulateSpec, Key>>
        : true;

/**
 * Keys a `select` object may name: fields, and on a document the meta keys.
 * Nested keys are allowed under groups, array items, block names and populated relations or joins.
 */
export type Select<
  Collections,
  F extends Fields,
  PopulateSpec,
  Document extends boolean = true,
  L extends string = string,
> = {
  [K in keyof F]?: SelectField<Collections, F[K], PopulateSpec, K>;
} & (Document extends true
  ? {
      id?: true;
      createdAt?: true;
      updatedAt?: true;
      createdBy?: true;
      updatedBy?: true;
      publishedAt?: true;
      hasDraft?: true;
      permalink?: true;
    } & ([L] extends [never]
      ? {}
      : {
          locale?: true;
          locales?: true;
          sharedDraft?: true;
          syncStructure?: true;
          syncStructureDefault?: true;
          alternates?: true;
        })
  : {});

/** {@link Select}, or a plain record for an untyped schema. */
export type SelectArg<
  Collections,
  F extends Fields,
  PopulateSpec,
  Document extends boolean = true,
  L extends string = string,
> =
  Wide<Collections> extends true
    ? Record<string, any>
    : Select<Collections, F, PopulateSpec, Document, L>;

/**
 * `Provided` with every key that `Allowed` lacks mapped to `never`, at every level. Generic inference skips excess
 * property checks, so this rejects them. An object under a key that allows only `true` maps to `never`; without that rule
 * `keyof never` accepts every key.
 */
export type Exact<Provided, Allowed> = Provided extends object
  ? [Allowed] extends [never]
    ? never
    : {
        [K in keyof Provided]: K extends keyof Allowed
          ? Exact<Provided[K], Exclude<Allowed[K], true | undefined>>
          : never;
      }
  : Provided;

/**
 * Read options of `find`, `findOne`, `findById` and `getGlobal`. Globals have no `id`, `createdAt` or `updatedAt`.
 * `L` is the instance's locale union, `never` without `localization`.
 */
export type ReadOptions<
  Collections,
  F extends Fields,
  Document extends boolean = true,
  L extends string = string,
> = {
  /** `false` returns ids. An object resolves only the listed paths, `true` one hop. Default: every relation up to `depth`. */
  populate?: boolean | PopulateArg<Collections, F>;
  /** Hops resolved when `populate` is not an object. */
  depth?: number;
  /**
   * The fields a read returns. `id` always comes back; the other meta keys only when listed. `true` keeps a value as
   * `populate` leaves it: an id, ids, a document or documents. An object lists the keys inside a group, or inside a relation or
   * join that `populate` resolves. `{}` returns only `id`. Hooks see the full documents; `afterOperation` sees the result.
   * Default: every field.
   */
  select?: SelectArg<Collections, F, number, Document, L>;
  /** The locale to read. Default: the default locale. Collections and globals that are not `localized` ignore it. Without `localization`, the type is `never`. */
  locale?: L;
  /** Whether a missing value or locale reads as the default locale's. Default: `localization.fallback`. */
  fallback?: boolean;
  /** Adds `alternates` to documents of localized collections with a `permalink`: the URL of each published locale, and `"x-default"`. Costs one read per locale. */
  alternates?: boolean;
  /** Adds `permalink` to documents: the public URL in the read's locale, `null` without one. Collections only. */
  permalink?: boolean;
  /**
   * How rich text reads, populated documents included: `html` is the rendered HTML, `json` the stored Tiptap document,
   * which a write takes back. Default: `richtext.output` of `defineCms()`, else `html`.
   */
  richtext?: RichtextOutput;
};

/** The options of `find` and `findOne` next to the {@link ReadOptions}. `O` is `custom` for an orderable collection. */
export type QueryOptions<F extends Fields, O extends string = never> = {
  /**
   * Filters on fields, `createdBy` / `updatedBy` (user ids) and the times. A plain value matches equal values, `null`
   * an empty or missing field, and an object takes operators. `undefined` adds no filter. `custom: null` matches the
   * documents of an `orderable` collection that no reorder has placed yet.
   */
  where?: WhereOf<F, O>;
  /**
   * The order: a key, `-key` for descending, or a list of them. Empty values come last. `custom` is the custom order of
   * an `orderable` collection, with the documents no reorder has placed first, newest first. Default: the custom order
   * there, newest first elsewhere.
   */
  sort?: SortOf<F, O>;
  /** Maximum number of documents. */
  limit?: number;
  /** The number of matching documents to skip. Use it with `limit` and `sort` to read pages. */
  offset?: number;
};

/** The options of `count`. `O` is `custom` for an orderable collection. */
export type CountOptions<
  F extends Fields,
  L extends string = string,
  O extends string = never,
> = Pick<QueryOptions<F, O>, "where"> & {
  /** The locale whose values `where` matches. Default: the default locale. */
  locale?: L;
  /** Whether a missing value or locale reads as the default locale's. Default: `localization.fallback`. */
  fallback?: boolean;
};

/** The options of `reorder`. */
export type ReorderOptions<F extends Fields, L extends string = string> = {
  /**
   * Makes the order of this sort the custom order first, for every document, then places the document: the order a
   * list shows. Needs an `update` rule without a `where`.
   */
  sort?: SortOf<F, "custom">;
  /** The locale whose values `sort` reads. Default: the default locale. */
  locale?: L;
  /** Whether a missing value or locale reads as the default locale's. Default: `localization.fallback`. */
  fallback?: boolean;
};

/** Checks the `populate` and `select` literals at every level. */
export type Checked<
  Options extends ReadOptions<Collections, F, Document, L>,
  Collections,
  F extends Fields,
  DefaultDepth extends number = 2,
  Document extends boolean = true,
  L extends string = string,
> = Options & {
  populate?: Exact<Options["populate"], PopulateArg<Collections, F>>;
  select?: Exact<
    Options["select"],
    SelectArg<Collections, F, PopulateOf<Options, DefaultDepth>, Document, L>
  >;
};
