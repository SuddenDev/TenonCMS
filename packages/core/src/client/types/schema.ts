import type {
  AlternatesOf,
  PermalinkMeta,
  Field,
  Fields,
  GlobalLocaleMeta,
  GlobalFieldsRead,
  GlobalMeta,
  Locale,
  LocaleMeta,
  PopulateOf,
  Read,
  ReadDoc,
  Schema,
  SelectOf,
} from "../../schema/index.ts";
import type { Replace } from "../../schema/inference/common.ts";
import type { RichtextOutput, RichtextOutputOf } from "../../richtext/config/output.ts";
import type { Register } from "../index.ts";

// Fields as the HTTP API sends them: private fields optional, inside groups, array items and block items too.
// Untyped fields (the admin's) stay as they are. The recursion would not terminate.
type HttpFields<F> = string extends keyof F ? F : { [K in keyof F]: HttpField<F[K]> };

type HttpField<F> = F extends { private: true } ? Omit<HttpGroup<F>, "required"> : HttpGroup<F>;

type HttpGroup<F> = F extends { type: "group" | "array"; fields: infer G }
  ? Replace<F, "fields", HttpFields<G>>
  : F extends { type: "blocks"; blocks: infer B }
    ? Replace<F, "blocks", { [K in keyof B]: Replace<B[K], "fields", HttpBlockFields<B[K]>> }>
    : F;

type HttpBlockFields<B> = B extends { fields: infer G } ? HttpFields<G> : never;

// `Extract` keeps the result assignable to `Fields`.
type Http<R> = string extends keyof R
  ? R
  : {
      [K in keyof R]: Omit<R[K], "fields"> & {
        fields: R[K] extends { fields: infer F } ? Extract<HttpFields<F>, Fields> : never;
      };
    };

/** The collections of `C` as the HTTP API sends them: `private` fields are optional. Use them to type browser code; the client's read types build on them. */
export type Collections<C extends { schema: Schema }> = Http<
  NonNullable<C["schema"]["collections"]>
>;

/** The globals of `C` as the HTTP API sends them: `private` fields are optional. */
export type Globals<C extends { schema: Schema }> = Http<NonNullable<C["schema"]["globals"]>>;

/** The registered `cms` type, or an untyped schema without a registration. */
export type RegisteredCms = Register extends { cms: infer C extends { schema: Schema } }
  ? C
  : { schema: Schema };

export type CollectionFields<
  C extends { schema: Schema },
  K extends keyof Collections<C>,
> = Collections<C>[K]["fields"];

export type GlobalFields<
  C extends { schema: Schema },
  K extends keyof Globals<C>,
> = Globals<C>[K]["fields"];

export type Depth<C> = C extends { populate: { depth: infer D extends number } } ? D : 2;

/** The default output of rich text of `C`, its `richtext.output`. */
export type Output<C> = C extends { richtext: { output: infer R extends RichtextOutput } }
  ? R
  : "html";

export type ReadCollection<
  C extends { schema: Schema },
  K extends keyof Collections<C>,
  O,
> = ReadDoc<
  Collections<C>,
  CollectionFields<C, K>,
  PopulateOf<O, Depth<C>>,
  SelectOf<O>,
  LocaleMeta<Collections<C>[K], Locale<C>, SelectOf<O>, AlternatesOf<O>> &
    PermalinkMeta<O, SelectOf<O>>,
  RichtextOutputOf<O, Output<C>>
>;

export type ReadGlobal<
  C extends { schema: Schema },
  K extends keyof Globals<C>,
  O,
> = GlobalFieldsRead<
  Globals<C>[K],
  Read<
    Collections<C>,
    GlobalFields<C, K>,
    PopulateOf<O, Depth<C>>,
    SelectOf<O>,
    RichtextOutputOf<O, Output<C>>
  >
> &
  GlobalMeta<SelectOf<O>> &
  GlobalLocaleMeta<Globals<C>[K], Locale<C>, SelectOf<O>>;

/**
 * A document of collection `K` as a read with options `O` returns it, `populate` and `select` included.
 * @example
 * const options = { where: { path }, populate: true } as const
 * type Page = DocumentOf<'pages', typeof options>
 */
export type DocumentOf<
  K extends keyof Collections<C> & string,
  O = {},
  C extends { schema: Schema } = RegisteredCms,
> = ReadCollection<C, K, O>;

/** Global `K` as `getGlobal()` with options `O` returns it. */
export type GlobalOf<
  K extends keyof Globals<C> & string,
  O = {},
  C extends { schema: Schema } = RegisteredCms,
> = ReadGlobal<C, K, O>;

/**
 * The items of a `blocks` value `V` from a read, narrowed to the block types `T`. All items without `T`.
 * A block name as `V` finds the blocks of that name in every `blocks` field of the CMS, as a read with default options
 * returns them. A name used by blocks of different fields gives their union.
 * @example
 * type Hero = BlockOf<Page['content'], 'hero'>
 * type AnyHero = BlockOf<'hero'>
 */
export type BlockOf<
  V extends BlockName<C> | readonly unknown[] | null | undefined,
  T extends BlockTypeOf<V> = BlockTypeOf<V>,
  C extends { schema: Schema } = RegisteredCms,
> = [V] extends [string] ? NamedBlock<V, C> : Extract<ItemOf<V>, { blockType: T }>;

/**
 * The props `<Blocks>` gives the component of a block: the block, and `edit(path)`, the `data-cms` value of a field
 * inside it. `B` is a block name, as in {@link BlockOf}, or the block's own type.
 * @example
 * export function Hero({ block, edit }: BlockProps<'hero'>) {}
 */
export type BlockProps<
  B extends BlockName<C> | object = Record<string, unknown>,
  C extends { schema: Schema } = RegisteredCms,
> = {
  block: ([B] extends [string] ? BlockOf<B, never, C> : B) & { id?: string; blockType: string };
  edit: (path?: string) => string | undefined;
};

type ItemOf<V> = NonNullable<V> extends readonly (infer I)[] ? I : never;
type BlockTypeOf<V> = ItemOf<V> extends { blockType: infer T extends string } ? T : never;

// An untyped schema names no blocks, so any name is a loose item.
type BlockName<C extends { schema: Schema }> = string extends keyof Collections<C>
  ? string
  : CmsBlock<C> extends { blockType: infer T extends string }
    ? T
    : never;

type NamedBlock<
  V extends string,
  C extends { schema: Schema },
> = string extends keyof Collections<C>
  ? { id: string; blockType: V } & Record<string, unknown>
  : Extract<CmsBlock<C>, { blockType: V }>;

/** Every block item of `C`, from each `blocks` field of its collections and globals. */
type CmsBlock<C extends { schema: Schema }> = ReadItems<C, BlocksFields<OwnerFields<C>>>;

type OwnerFields<C extends { schema: Schema }> =
  | { [K in keyof Collections<C>]: Collections<C>[K]["fields"] }[keyof Collections<C>]
  | { [K in keyof Globals<C>]: Globals<C>[K]["fields"] }[keyof Globals<C>];

// Every `blocks` field in `F`, also inside groups, arrays and blocks. A shared block MAY contain itself, so the walk
// stops a few levels down.
type BlocksFields<F, D extends unknown[] = []> = D["length"] extends 6
  ? never
  : F extends unknown
    ? {
        [K in keyof F]: F[K] extends { type: "blocks"; blocks: infer B }
          ? F[K] | BlocksFields<BlockFields<B>, [...D, unknown]>
          : F[K] extends { type: "group" | "array"; fields: infer G }
            ? BlocksFields<G, [...D, unknown]>
            : never;
      }[keyof F]
    : never;

type BlockFields<B> = { [N in keyof B]: B[N] extends { fields: infer G } ? G : never }[keyof B];

// Each field reads on its own, with the default populate depth, like the field of a document.
type ReadItems<C extends { schema: Schema }, F> = F extends Field
  ? Read<Collections<C>, { value: F }, PopulateOf<{}, Depth<C>>, true, Output<C>> extends {
      value?: infer V;
    }
    ? ItemOf<V>
    : never
  : never;
