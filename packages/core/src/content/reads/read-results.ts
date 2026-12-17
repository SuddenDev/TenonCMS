import type { RichtextOutput } from "../../richtext/config/output.ts";
import type { RichtextDocument } from "../../richtext/config/types.ts";
import { renderRichtextFields } from "../../richtext/reads/render-fields.ts";
import { resolveRichtext } from "../../richtext/reads/resolve-richtext.ts";
import { resolveLinks } from "../../links/reads/resolve-links.ts";
import { type Core, type Inner } from "../../cms/runtime/types.ts";
import { collectionTarget, type ContentTarget, isMedia, target } from "../targets.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { beforeRead, afterRead } from "../lifecycle/run-read-hooks.ts";
import { type Fields } from "../../schema/index.ts";
import { type ReadOpts } from "./read-documents.ts";
import { decorate } from "../../media/images/decorate.ts";
import { type PopulatePlan, toPopulatePlan } from "../population/populate-plan.ts";
import { type SelectSpec, pick } from "../population/select-fields.ts";
import { applyRelationSelects, hasRelationSelects } from "../population/default-select.ts";
import { badSelectPath, metaKeys } from "../population/validate-select.ts";
import { populate } from "../population/populate.ts";
import { addAlternates } from "./alternates.ts";
import { addPermalinks } from "./permalinks.ts";
import { locOf } from "./loc-of.ts";
import { readDecision } from "../../access/read.ts";

/**
 * Runs `beforeRead` on the loaded documents, then population, then `afterRead`, then media URLs, then `alternates`
 * and `permalink` when asked for and selected, then the `select` of relations, then the read's `select`. Rich text
 * becomes HTML last, so hooks see its JSON and a field that `select` leaves out is not rendered.
 * @returns The documents as the read returns them.
 */
export async function readDocs(
  core: Core,
  s: Inner,
  name: ContentTarget,
  docs: Record<string, any>[],
  plan: PopulatePlan,
  select: SelectSpec | undefined,
  {
    alternates = false,
    permalink = false,
    richtext = core.richtextOutput,
  }: { alternates?: boolean; permalink?: boolean; richtext?: RichtextOutput },
) {
  const { collections } = core.schema;
  const { fields } = target(core, name);
  const { media } = core;
  const operation = name.kind === "collection" ? "read" : "getGlobal";

  const before = await beforeRead(core, s, name, docs, operation);
  const resolved = new WeakSet<RichtextDocument>();

  await populate(await databaseForScope(core, s), collections, fields, before, plan, {
    richtext: (values) => {
      for (const value of values) resolved.add(value);
      return resolveRichtext(core, s, values);
    },
    links: (values) => resolveLinks(core, s, values),
    perspective: s.perspective ?? "published",
    loc: (collection) => locOf(core, s, collectionTarget(collection)),
    access: (collection) => readDecision(core, s, collectionTarget(collection)),
    // Populated documents run their own collection's read hooks, in the scope of the outer read.
    before: (collection, docs) => beforeRead(core, s, collectionTarget(collection), docs, "read"),
    after: (collection, docs) => afterRead(core, s, collectionTarget(collection), docs, "read"),
    media:
      media &&
      ((doc, field) => decorate(media, doc, field.type === "image" ? field.image : undefined)),
  });

  let result = await afterRead(core, s, name, before, operation);
  if (media && isMedia(name)) result = result.map((d) => decorate(media, d));
  if (alternates && name.kind === "collection" && (!select || select.alternates))
    result = await addAlternates(core, s, name.name, result);
  if (permalink && name.kind === "collection" && (!select || select.permalink))
    result = await addPermalinks(core, s, name.name, result);

  if (hasRelationSelects(core.schema))
    result = result.map((d) => applyRelationSelects(collections, fields, d, select ?? true));
  if (select) result = result.map((d) => pick(collections, fields, d, select));
  return richtext === "html" ? renderRichtextFields(core, s, fields, result, resolved) : result;
}

/**
 * Builds the populate plan of read options and checks `select` against the fields and what `populate` resolves.
 * `meta` is false for globals, which have no meta keys.
 *
 * @returns The populate plan and the checked `select`.
 * @throws {Error} For a `select` path that does not fit.
 */
export function readPlan(
  core: Core,
  fields: Fields,
  options: ReadOpts,
  meta: readonly string[] | false = metaKeys(),
) {
  const plan = toPopulatePlan(options, core.populate.depth);
  const select = options.select as SelectSpec | undefined;

  const error = select && badSelectPath(core.schema.collections, fields, select, plan, "", meta);
  if (error) throw new Error(`Invalid select: ${error}`);

  return { plan, select };
}
