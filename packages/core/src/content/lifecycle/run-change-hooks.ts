import type { Core, Inner } from "../../cms/runtime/types.ts";
import { databaseForScope } from "../../cms/runtime/transaction.ts";
import { bumpContentVersion } from "../../db/queries/meta/content-version.query.ts";
import { runHooks } from "../../schema/runtime/run-hooks.ts";
import { STRUCTURE_SETTINGS, structureSettingsChanged } from "../reads/loc-of.ts";
import type { ContentTarget } from "../targets.ts";
import { slot } from "./collect-hooks.ts";
import { hookArgs } from "./hook-args.ts";

/**
 * Runs the `afterChange` or `afterDelete` hooks of a change of published content, then gives the content a new
 * version in the same transaction. A write that changes what published reads return MUST end here, or MUST call
 * `bumpContentVersion()` itself. Draft saves do neither, unless they change the custom order.
 * @returns The document after the last hook.
 */
export async function runChangeHooks<D>(
  core: Core,
  s: Inner,
  name: ContentTarget,
  stage: "afterChange" | "afterDelete",
  doc: D,
  extra: object,
): Promise<D> {
  if (name.kind === "global" && name.name === STRUCTURE_SETTINGS) structureSettingsChanged(s);

  const result = await runHooks(slot(core, name, stage), "doc", doc, hookArgs(s, name, extra));
  await bumpContentVersion(await databaseForScope(core, s));
  return result;
}
