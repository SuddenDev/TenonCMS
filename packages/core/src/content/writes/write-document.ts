import type { Core, Inner } from "../../cms/runtime/types.ts";
import { type ContentTarget, target } from "../targets.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { hookArgs } from "../lifecycle/hook-args.ts";
import { loadGlobal } from "../../db/queries/globals/load-global.query.ts";
import { loadDoc } from "../../db/queries/documents/load-document.query.ts";
import { loadLocaleDoc } from "../../db/queries/locales/load-locale-doc.query.ts";
import type { Loc, Perspective } from "../../db/queries/document-sql.ts";
import { locOf } from "../reads/loc-of.ts";
import { prepareData } from "./prepare-data.ts";
import { persistDocument } from "./persist-document.ts";
import { guard } from "../../access/rule.ts";
import { dropDenied } from "../../access/field-access.ts";
import { ConflictError } from "../../errors.ts";
import { nestedParentKey } from "../integrity/nested-stages.ts";
import { requireUnscheduled } from "../../schedule/operations/require-unscheduled.ts";
import type { Db } from "../../db/types.ts";
import { bumpContentVersion } from "../../db/queries/meta/content-version.query.ts";
import { levelsOf } from "../reads/read-documents.ts";
import { lastSortOrder, setSortOrder } from "../../db/queries/documents/sort-order.query.ts";

export type WriteMode = "save" | "draft" | "publish" | "deletion-effect";
export type WriteOperation = "create" | "update" | "setGlobal";

type WriteRequest = {
  target: ContentTarget;
  operation: WriteOperation;
  input: unknown;
  id?: string;
  mode?: WriteMode;
  /** The `updatedAt` the caller loaded. A newer stored document refuses the write. */
  updatedAt?: string;
};

/** Facts of one write, shared only by its preparation and persistence stages. */
export type WriteState = {
  core: Core;
  scope: Inner;
  database: Db;
  target: ContentTarget;
  operation: WriteOperation;
  id?: string;
  mode: WriteMode;
  fields: ReturnType<typeof target>["fields"];
  locale?: Loc;
  source?: Record<string, any>;
  sourceData?: Record<string, any>;
  originalDoc?: Record<string, any>;
  args: ReturnType<typeof hookArgs> & {
    operation: WriteOperation;
    originalDoc?: Record<string, any>;
  };
};

/**
 * Owns access, source selection, preparation and persistence for saves, drafts, publishing and deletion effects.
 * Drafts run before hooks and type checks, but skip custom validation, integrity and after-change hooks.
 * Publish compares hooks against published content. Deletion effects bypass access and reference checks.
 * A stale `updatedAt` throws a `ConflictError` after access and before any hook. A draft of a locale with a scheduled
 * publish throws a `ValidationError`: the schedule locks it. A save or draft that gives a document of an orderable
 * nested collection another parent puts it last in the custom order, so last in its new level. A document of a nested
 * collection goes where its parent is first: see `requireParent()`.
 * @returns The document after read hooks, or `undefined` for a missing update target.
 */
export async function writeDocument(core: Core, scope: Inner, request: WriteRequest) {
  const { target: name, operation, id, mode = "save" } = request;
  const entry = target(core, name);
  const database = await databaseForScope(core, scope);
  const locale = await locOf(core, { ...scope, fallback: false }, name);
  const accessOperation = operation === "create" ? "create" : "update";
  if (mode !== "deletion-effect") {
    await guard(core, scope, name, accessOperation, { id, data: request.input });
  }
  if (mode === "draft" && operation !== "create")
    await requireUnscheduled(database, name, id, locale?.locale);

  const sourcePerspective: Perspective =
    mode === "draft" || mode === "publish" ? "drafts" : "published";
  const source = await loadSource(database, name, id, sourcePerspective, locale);
  if (id && !source) return undefined;
  // ponytail: millisecond token. Two writes in the same millisecond pass; add a version column if that matters.
  if (request.updatedAt && source?.updatedAt !== request.updatedAt)
    throw new ConflictError([], "Changed since it was loaded", "CHANGED");
  const originalDoc =
    mode === "publish" ? await loadSource(database, name, id, "published", locale) : source;
  const sourceData =
    locale && source
      ? await withInheritedParent(database, name, locale, source, {
          key: nestedParentKey({ core, target: name }),
          perspective: sourcePerspective,
        })
      : source;
  const args = hookArgs(scope, name, { operation, id, originalDoc, draft: mode === "draft" });
  const state: WriteState = {
    core,
    scope,
    database,
    target: name,
    operation,
    id,
    mode,
    fields: entry.fields,
    locale,
    source,
    sourceData,
    originalDoc,
    args,
  };

  const input =
    mode === "deletion-effect"
      ? request.input
      : await dropDenied(core, scope, name, accessOperation, request.input, sourceData);
  const preparedData = await prepareData(state, input);
  const level = await levelBefore(state);
  const saved = await persistDocument(state, preparedData);
  await placeMovedLast(state, level);
  return saved;
}

// The data a localized write builds on. The first version of a language sits where the default language has the document,
// so a write that names no parent keeps it in its level. A `null` in the input still puts it on the top level.
async function withInheritedParent(
  db: Db,
  name: ContentTarget,
  loc: Loc,
  source: Record<string, any>,
  { key, perspective }: { key?: string; perspective: Perspective },
) {
  const data = withoutLocaleMeta(source);
  if (!key || !loc.keys.includes(key) || source.locales.includes(loc.locale)) return data;
  const base = await loadSource(db, name, source.id, perspective, {
    ...loc,
    locale: loc.defaultLocale,
  });
  return { ...data, [key]: base?.[key] ?? null };
}

// The parent of a document as the admin's list shows it: with drafts, and from the default language while the language
// has no version. `undefined` where a write gives no new place: outside an update of an orderable nested collection.
async function levelBefore(state: WriteState): Promise<string | null | undefined> {
  const { core, scope, target: name, operation, mode, id } = state;
  if (operation !== "update" || !id || (mode !== "save" && mode !== "draft")) return undefined;
  if (name.kind !== "collection") return undefined;
  const entry = core.schema.collections[name.name];
  if (!entry.orderable || !entry.nested) return undefined;
  return levelInList(core, scope, name.name, id);
}

// A document that leaves its level for another goes last in the custom order. The place is one for every locale and
// perspective, so it is last in its old level, too, wherever that level still shows. Without a custom order nothing
// moves: unplaced documents keep their newest-first order.
async function placeMovedLast(state: WriteState, before: string | null | undefined) {
  const { core, scope, target: name, mode, id, database } = state;
  if (before === undefined || !id) return;
  const after = await levelInList(core, scope, name.name, id);
  if (after === before) return;

  const last = await lastSortOrder(database, name.name);
  if (last === undefined) return;
  await setSortOrder(database, name.name, id, last + 1);
  // The live order changes with a draft, too, and a draft save does not bump.
  if (mode === "draft") await bumpContentVersion(database);
}

async function levelInList(core: Core, scope: Inner, collection: string, id: string) {
  const list = { ...scope, perspective: "drafts", fallback: true } as const;
  return (await levelsOf(core, list, collection, [id])).get(id) ?? null;
}

/**
 * Loads the document a write starts from, in a perspective: the merged locale document of a localized entry, else the
 * plain one.
 * @returns The document, or `undefined` when the perspective does not see it.
 */
export async function loadSource(
  db: Db,
  name: ContentTarget,
  id: string | undefined,
  perspective: Perspective,
  loc?: Loc,
) {
  if (loc && (name.kind === "global" || id))
    return loadLocaleDoc(db, name, id ?? "", perspective, loc);
  if (name.kind === "global") return loadGlobal(db, name.name, perspective);
  return id ? loadDoc(db, name.name, id, perspective) : undefined;
}

// Read metadata is reserved only on localized targets.
const withoutLocaleMeta = ({
  locale,
  locales,
  sharedDraft,
  syncStructure,
  syncStructureDefault,
  ...data
}: Record<string, any>) => data;
