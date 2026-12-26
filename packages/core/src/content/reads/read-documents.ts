import {
  countDocs,
  countDocsBy,
  findDocs,
} from "../../db/queries/documents/find-documents.query.ts";
import { type LocalApi } from "../../schema/index.ts";
import { type Core, type Inner } from "../../cms/runtime/types.ts";
import { collectionTarget } from "../targets.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { readDocs, readPlan } from "./read-results.ts";
import { locOf } from "./loc-of.ts";
import { validateQuery } from "./validate-query.ts";
import { metaKeys } from "../population/validate-select.ts";
import { requireRead, checkQueryKeys } from "../../access/read.ts";

export type ReadOpts = NonNullable<Parameters<LocalApi["find"]>[1]> & { id?: string };
export type CountOpts = NonNullable<Parameters<LocalApi["count"]>[1]>;

/**
 * Shared by `find`, `findOne` and `findById`. The read rule's `where` narrows the query.
 * @returns The matching documents after read hooks, population and `select`.
 * @throws {ValidationError} For an invalid `where`, `sort`, `limit` or `offset`, or a key the caller MAY NOT read.
 * @throws {ForbiddenError} When the read rule denies.
 */
export async function read(core: Core, s: Inner, collection: string, options: ReadOpts) {
  const entry = core.schema.collections[collection];
  const query = validateQuery(entry, options);
  const { plan, select } = readPlan(core, entry.fields, options, metaKeys(entry.localized));

  const keys = [...query.filters, ...query.sort];
  const bounds = await requireQueryBounds(core, s, collection, keys, { id: options.id });

  const docs = await findDocs(await databaseForScope(core, s), collection, {
    ...query,
    ...bounds,
    id: options.id,
  });
  return readDocs(core, s, collectionTarget(collection), docs, plan, select, options);
}

/**
 * The number of documents `read()` would find for `where`, under the same read rule, perspective and locale.
 * @throws {ValidationError} For an invalid `where`, or a key the caller MAY NOT read.
 * @throws {ForbiddenError} When the read rule denies.
 */
export async function countDocuments(core: Core, s: Inner, collection: string, options: CountOpts) {
  const { filters } = validateQuery(core.schema.collections[collection], { where: options.where });

  const bounds = await requireQueryBounds(core, s, collection, filters);

  return countDocs(await databaseForScope(core, s), collection, { filters, ...bounds });
}

/**
 * The number of documents `read()` would find inside each of `ids`: those whose parent field (`nested.parent`) holds
 * the id, under the same read rule, perspective and locale. A filter of `where` narrows them, so a `beforeOperation`
 * hook MAY too. The collection MUST be nested.
 * @returns A count for every id, `0` for an id with no nested documents or an unknown one.
 * @throws {ValidationError} For a `where` the collection does not take, or a key the caller MAY NOT read.
 * @throws {ForbiddenError} When the read rule denies.
 */
export async function countNestedDocuments(
  core: Core,
  s: Inner,
  collection: string,
  ids: readonly string[],
  options: CountOpts,
): Promise<Record<string, number>> {
  const entry = core.schema.collections[collection];
  const parent = entry.nested!.parent;
  if (!ids.length) return {};
  const { filters } = validateQuery(entry, { where: options.where });
  const inside = { key: parent, op: "in", value: [...ids] } as const;

  const bounds = await requireQueryBounds(core, s, collection, [...filters, inside]);

  const db = await databaseForScope(core, s);
  const counts = await countDocsBy(db, collection, parent, {
    filters: [...filters, inside],
    ...bounds,
  });
  return Object.fromEntries(ids.map((id) => [id, counts.get(id) ?? 0]));
}

/**
 * The ids of the documents in the order `sort` gives a find of the caller, in the same perspective and locale. `where`
 * narrows them, e.g. to one level of a nested collection. The read rule's `where` does not, so the documents the caller
 * cannot see keep their place among the others.
 * @throws {ValidationError} For an invalid `sort` or `where`, or a key the caller MAY NOT read.
 * @throws {ForbiddenError} When the read rule denies.
 */
export async function sortedIds(
  core: Core,
  s: Inner,
  collection: string,
  sort: unknown,
  where?: Record<string, unknown>,
) {
  const query = validateQuery(core.schema.collections[collection], { sort, where });

  const keys = [...query.filters, ...query.sort];
  const { perspective, loc, fields } = await requireQueryBounds(core, s, collection, keys);

  const docs = await findDocs(await databaseForScope(core, s), collection, {
    sort: query.sort,
    filters: query.filters,
    perspective,
    loc,
    fields,
  });
  return docs.map((d) => d.id);
}

/**
 * The level of each document of a nested collection: the id in its parent field, or `null` on the top level. It reads
 * in the caller's perspective and locale, so an untranslated document has its fallback's parent when the locale falls
 * back, as in a list. The read rule does not apply: callers check access themselves.
 * @returns A level for each id the perspective sees. A missing document has none.
 */
export async function levelsOf(
  core: Core,
  s: Inner,
  collection: string,
  ids: readonly string[],
): Promise<Map<string, string | null>> {
  const parent = core.schema.collections[collection].nested!.parent;
  const db = await databaseForScope(core, s);
  const loc = await locOf(core, s, collectionTarget(collection));

  const levels = new Map<string, string | null>();
  for (const id of ids) {
    const [doc] = await findDocs(db, collection, { id, perspective: s.perspective, loc });
    if (!doc) continue;
    const value = doc[parent];
    levels.set(id, typeof value === "string" && value ? value : null);
  }
  return levels;
}

/**
 * Checks that the caller MAY read the collection and filter or sort by `keys`.
 * @returns The bounds every find and count of the caller runs in: the read rule's `where`, the perspective, the locale and
 * the fields.
 */
async function requireQueryBounds(
  core: Core,
  s: Inner,
  collection: string,
  keys: readonly { key: string }[],
  document?: { id?: string },
) {
  const name = collectionTarget(collection);
  const access = await requireRead(core, s, name, document);
  await checkQueryKeys(core, s, name, keys);

  return {
    access: access === true ? undefined : access,
    perspective: s.perspective,
    loc: await locOf(core, s, name),
    fields: core.schema.collections[collection].fields,
  };
}
