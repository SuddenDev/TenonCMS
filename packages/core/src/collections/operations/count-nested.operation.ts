import type { Core, Scope } from "../../cms/runtime/types.ts";
import type { LocalApi } from "../../cms/api/local-api.ts";
import { collectionTarget } from "../../content/targets.ts";
import { runOperation } from "../../content/lifecycle/run-operation.ts";
import { countNestedDocuments } from "../../content/reads/read-documents.ts";

/**
 * Counts the nested documents of each id, between `beforeOperation` and `afterOperation` hooks. The hooks get
 * `{ collection, ids, options }` as `args` and the counts by id as `result`.
 */
export async function countNested(
  core: Core,
  scope: Scope,
  collection: string,
  ids: readonly string[],
  options: NonNullable<Parameters<LocalApi["countNested"]>[2]> = {},
) {
  return runOperation(
    core,
    scope,
    "countNested",
    collectionTarget(collection),
    { collection, ids, options },
    (s, args) => countNestedDocuments(core, s, collection, args.ids, args.options),
  );
}
