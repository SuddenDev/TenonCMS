import type { Core, Inner, Scope } from "../../cms/runtime/types.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { ValidationError } from "../../errors.ts";
import { guard, guardAll } from "../../access/rule.ts";
import { type ContentTarget, collectionTarget } from "../../content/targets.ts";
import { runOperation } from "../../content/lifecycle/run-operation.ts";
import { hookArgs } from "../../content/lifecycle/hook-args.ts";
import { locOf } from "../../content/reads/loc-of.ts";
import { levelsOf, sortedIds } from "../../content/reads/read-documents.ts";
import { runHooks } from "../../schema/runtime/run-hooks.ts";
import { webhookHooks } from "../../webhooks/emit-webhooks.ts";
import type { Db } from "../../db/types.ts";
import { loadDoc } from "../../db/queries/documents/load-document.query.ts";
import { bumpContentVersion } from "../../db/queries/meta/content-version.query.ts";
import {
  loadSortOrder,
  nearestSortOrder,
  placeUnordered,
  renumberSortOrder,
  reslotSortOrder,
  setSortOrder,
} from "../../db/queries/documents/sort-order.query.ts";

/** Where `reorder()` puts a document: directly before or directly after another document of its collection. */
export type Placement = { before: string } | { after: string };

/**
 * Puts document `id` directly before or after another one in the custom order, as an `update` operation in one
 * transaction. Documents without a place get theirs first, in the order reads show them. With `sort`, the custom order
 * of every document first becomes the order of that sort, as a find in the scope's perspective and locale sorts it. When
 * no number fits between the neighbours, the collection is numbered again.
 *
 * In a nested collection, the neighbour MUST be in the same level: it has the same parent in the scope's locale, read
 * with drafts as the admin lists them. `sort` then orders that level alone, in the places its documents hold, so the
 * other levels keep their order.
 * @returns `false` for a missing document.
 * @throws {ValidationError} For a placement next to itself, an unknown neighbour, a neighbour in another level or an
 * invalid `sort`.
 * @throws {ForbiddenError} When the `update` rule denies, or returns a `where` with `sort`.
 */
export async function reorder(
  core: Core,
  scope: Scope,
  collection: string,
  id: string,
  placement: Placement,
  sort?: unknown,
) {
  const name = collectionTarget(collection);
  // A sort moves every document, so the rule MUST allow `update` without a `where`.
  if (sort !== undefined) await guardAll(core, scope, name, "update");

  return runOperation(core, scope, "update", name, { collection, id, placement }, (s, args) =>
    reorderDocument(core, s, name, args.id, args.placement, sort),
  );
}

async function reorderDocument(
  core: Core,
  s: Inner,
  name: ContentTarget,
  id: string,
  placement: Placement,
  sort: unknown,
) {
  const [side, neighbour] =
    "before" in placement
      ? (["before", placement.before] as const)
      : (["after", placement.after] as const);
  if (neighbour === id)
    throw new ValidationError({ [side]: "A document cannot go next to itself" });

  await guard(core, s, name, "update", { id });
  const db = await databaseForScope(core, s);
  if ((await loadSortOrder(db, name.name, id)) === undefined) return false;
  if ((await loadSortOrder(db, name.name, neighbour)) === undefined)
    throw new ValidationError({ [side]: "Unknown document" });

  const nested = core.schema.collections[name.name].nested;
  const level = nested && (await requireSameLevel(core, s, name.name, id, neighbour, side));

  if (sort === undefined) await placeUnordered(db, name.name);
  else if (nested) {
    await placeUnordered(db, name.name);
    const where = { [nested.parent]: level ?? null };
    await reslotSortOrder(db, name.name, await sortedIds(core, s, name.name, sort, where));
  } else await renumberSortOrder(db, name.name, await sortedIds(core, s, name.name, sort));
  let place = await placeNextTo(db, name.name, id, neighbour, side);
  if (place === undefined) {
    await renumberSortOrder(db, name.name);
    place = (await placeNextTo(db, name.name, id, neighbour, side))!;
  }
  await setSortOrder(db, name.name, id, place);

  await bumpContentVersion(db);
  await queueWebhooks(core, s, name, id);
  return true;
}

// The level of `id`, after a check that `neighbour` shares it. Drafts count, as the admin lists them.
async function requireSameLevel(
  core: Core,
  s: Inner,
  collection: string,
  id: string,
  neighbour: string,
  side: "before" | "after",
) {
  const levels = await levelsOf(core, { ...s, perspective: "drafts" }, collection, [id, neighbour]);
  const level = levels.get(id) ?? null;
  if (level !== (levels.get(neighbour) ?? null))
    throw new ValidationError({ [side]: "Not in the same level" });
  return level;
}

// The middle between the neighbour and the nearest document beyond it, or one step past an end. `undefined` when no
// number lies strictly between them, e.g. after many moves into the same gap or for two equal places.
async function placeNextTo(
  db: Db,
  collection: string,
  id: string,
  neighbour: string,
  side: "before" | "after",
) {
  const at = (await loadSortOrder(db, collection, neighbour))!;
  const beyond = await nearestSortOrder(db, collection, at, side, [id, neighbour]);
  if (beyond === undefined) return side === "after" ? at + 1 : at - 1;
  const middle = (at + beyond) / 2;
  return middle !== at && middle !== beyond ? middle : undefined;
}

// The data stays the same, so only webhooks hear of the new order: for a published document, an `update`.
async function queueWebhooks(core: Core, s: Inner, name: ContentTarget, id: string) {
  const hooks = webhookHooks(core, name, "afterChange");
  if (!hooks.length) return;

  const loc = await locOf(core, s, name);
  const doc = await loadDoc(await databaseForScope(core, s), name.name, id, "published", loc);
  if (doc)
    await runHooks(hooks, "doc", doc, hookArgs(s, name, { operation: "update", previousDoc: doc }));
}
