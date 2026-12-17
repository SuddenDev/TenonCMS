import type { Core, Scope } from "../../cms/runtime/types.ts";
import { databaseForScope, transaction } from "../../cms/runtime/transaction.ts";
import { targetOfKey } from "../../content/targets.ts";
import { bumpContentVersion } from "../../db/queries/meta/content-version.query.ts";
import type { Db } from "../../db/types.ts";
import { unknownTargets } from "./check-archive.ts";

/**
 * Deletes the stored content of collections and globals that the schema no longer has: their documents or global,
 * locale rows, versions, locks, queued jobs and recorded localized fields, in one transaction. Runs no hooks. The
 * files of a removed media library stay in storage.
 * @param dryRun Finds the content and deletes nothing.
 * @returns The rows found per `collection:<name>` and `global:<name>`: its documents or global, and its versions.
 */
export async function pruneContent(
  core: Core,
  scope: Scope,
  { dryRun = false }: { dryRun?: boolean } = {},
): Promise<Record<string, number>> {
  if (dryRun) return unknownRows(core, await databaseForScope(core, scope));

  return transaction(core, scope, async (inner) => {
    const db = await databaseForScope(core, inner);
    const found = await unknownRows(core, db);
    for (const id of Object.keys(found)) await deleteTarget(db, id);
    await deleteUnknownState(core, db);
    if (Object.keys(found).length) await bumpContentVersion(db);
    return found;
  });
}

async function unknownRows(core: Core, db: Db) {
  const documents = await db
    .selectFrom("cms_documents")
    .select(["collection", (eb) => eb.fn.countAll().as("n")])
    .groupBy("collection")
    .execute();
  const globals = await db.selectFrom("cms_globals").select("name").execute();
  const versions = await db
    .selectFrom("cms_versions")
    .select(["target", (eb) => eb.fn.countAll().as("n")])
    .groupBy("target")
    .execute();

  const rows = new Map<string, number>();
  const add = (id: string, n: number) => rows.set(id, (rows.get(id) ?? 0) + n);
  for (const r of documents) add(`collection:${r.collection}`, Number(r.n));
  for (const r of globals) add(`global:${r.name}`, 1);
  for (const r of versions) add(r.target, Number(r.n));

  const unknown = new Set(unknownTargets(core, [...rows.keys()]));
  return Object.fromEntries([...rows].filter(([id]) => unknown.has(id)));
}

async function deleteTarget(db: Db, id: string) {
  const target = targetOfKey(id);
  if (target?.kind === "collection") {
    const documents = db
      .selectFrom("cms_documents")
      .select("id")
      .where("collection", "=", target.name);
    await db.deleteFrom("cms_document_locales").where("document_id", "in", documents).execute();
    await db.deleteFrom("cms_documents").where("collection", "=", target.name).execute();
  }
  if (target?.kind === "global") {
    await db.deleteFrom("cms_global_locales").where("name", "=", target.name).execute();
    await db.deleteFrom("cms_globals").where("name", "=", target.name).execute();
  }
  await db.deleteFrom("cms_versions").where("target", "=", id).execute();
  await db.deleteFrom("cms_locks").where("target", "=", id).execute();
  // Scheduled publishes of the deleted content.
  await db.deleteFrom("cms_jobs").where("status", "=", "queued").where("target", "=", id).execute();
}

// The recorded localized fields of every target the schema does not have, also of one without rows.
async function deleteUnknownState(core: Core, db: Db) {
  const state = await db.selectFrom("cms_schema_state").select(["kind", "name"]).execute();
  const entries = state.filter((r) => r.kind === "collection" || r.kind === "global");
  const unknown = new Set(
    unknownTargets(
      core,
      entries.map((r) => `${r.kind}:${r.name}`),
    ),
  );
  for (const { kind, name } of entries)
    if (unknown.has(`${kind}:${name}`))
      await db
        .deleteFrom("cms_schema_state")
        .where("kind", "=", kind)
        .where("name", "=", name)
        .execute();
}
