import { getBetterAuthVersion } from "@better-auth/core/context";
import type { BetterAuthOptions } from "better-auth";
import { getSchema } from "better-auth/db";
import { isPostgres } from "../create-db.ts";
import type { Db } from "../types.ts";
import { migrationNames } from "./cms.ts";

const KEY = "migrations";

/**
 * What the migrations of this version and these options produce: the CMS migrations, and the tables, columns and
 * indexes of better-auth, plugins and extra fields included. The version of better-auth covers changes of its migrator.
 * @returns Plain text, not a hash: the first SHA-256 of a process costs more than reading a few kilobytes.
 */
export function migrationFingerprint(db: Db, authOptions: BetterAuthOptions): string {
  const tables = Object.entries(getSchema(authOptions)).map(([name, { fields, ...table }]) => [
    name,
    table,
    Object.entries(fields).map(([column, f]) => [column, f.type, f.required, f.unique, f.index]),
  ]);
  const migrations = migrationNames.get(isPostgres(db) ? "postgres" : "sqlite");
  return JSON.stringify([migrations, getBetterAuthVersion(), tables]);
}

/**
 * The fingerprint of the last run that succeeded. Never call it in a transaction: a failed read ends one on Postgres.
 * @returns `undefined` before the first run. A database that does not answer reads the same, and the migrations that
 * follow throw its error.
 */
export async function loadFingerprint(db: Db): Promise<string | undefined> {
  const row = await db
    .selectFrom("cms_meta")
    .select("value")
    .where("key", "=", KEY)
    .executeTakeFirst()
    .catch(() => undefined);
  return row?.value;
}

/** Stores the fingerprint. Call it after the migrations, in their transaction where they have one. */
export async function storeFingerprint(db: Db, value: string): Promise<void> {
  await db
    .insertInto("cms_meta")
    .values({ key: KEY, value })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value }))
    .execute();
}
