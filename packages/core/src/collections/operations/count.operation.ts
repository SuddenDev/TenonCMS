import type { Core, Scope } from "../../cms/runtime/types.ts";
import type { LocalApi } from "../../cms/api/local-api.ts";
import { collectionTarget } from "../../content/targets.ts";
import { runOperation } from "../../content/lifecycle/run-operation.ts";
import { countDocuments } from "../../content/reads/read-documents.ts";

/** Counts the documents that match `where`, between `beforeOperation` and `afterOperation` hooks. */
export async function count(
  core: Core,
  scope: Scope,
  collection: string,
  options: NonNullable<Parameters<LocalApi["count"]>[1]> = {},
) {
  return runOperation(
    core,
    scope,
    "count",
    collectionTarget(collection),
    { collection, options },
    (s, args) => countDocuments(core, s, collection, args.options),
  );
}
