import { countDocs, findDocs } from "../../db/queries/documents/find-documents.query.ts";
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
 * The ids of the documents in the order `sort` gives a find of the caller, in the same perspective and locale. The read
 * rule's `where` does not narrow it, so the documents the caller cannot see keep their place among the others.
 * @throws {ValidationError} For an invalid `sort`, or a key the caller MAY NOT read.
 * @throws {ForbiddenError} When the read rule denies.
 */
export async function sortedIds(core: Core, s: Inner, collection: string, sort: unknown) {
  const { sort: order } = validateQuery(core.schema.collections[collection], { sort });

  const { perspective, loc, fields } = await requireQueryBounds(core, s, collection, order);

  const docs = await findDocs(await databaseForScope(core, s), collection, {
    sort: order,
    perspective,
    loc,
    fields,
  });
  return docs.map((d) => d.id);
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
