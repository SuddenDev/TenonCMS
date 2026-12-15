import { isPostgres } from "../create-db.ts";
import type { Db } from "../types.ts";
import { migrator } from "./cms.ts";
import { loadFingerprint, migrationFingerprint, storeFingerprint } from "./fingerprint.ts";
import { sql } from "kysely";
import { createLogger } from "@better-auth/core/env";
import type { BetterAuthOptions } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

// Any fixed key. It differs from Kysely's own migration lock, which only covers the CMS migrations.
const LOCK = 74_656_239_013;
const TRIES = 10;

// ponytail: node:sqlite and Durable Objects migrate without a transaction or lock. Run one instance per database.
/**
 * Runs the CMS migrations, then the better-auth migrations, plugin tables included, and stores their fingerprint. An
 * instance that finds its own fingerprint stops after that one read. Where the dialect runs DDL in a transaction
 * (Postgres, PGlite, libSQL), all of it runs in one, so a failed run changes nothing. Instances that start together on
 * a fresh database migrate one after the other: Postgres waits for an advisory lock, libSQL for the database's write
 * lock.
 * @throws The first migration error.
 */
export async function migrate(db: Db, authOptions: BetterAuthOptions) {
  const fingerprint = migrationFingerprint(db, authOptions);
  if ((await loadFingerprint(db)) === fingerprint) return;

  if (!db.getExecutor().adapter.supportsTransactionalDdl) {
    await runMigrations(db, authOptions);
    return storeFingerprint(db, fingerprint);
  }

  // A libSQL file answers busy instead of waiting. The client then keeps the failed `BEGIN` open on that connection,
  // so its next commit fails too (@libsql/client 0.18). So each try checks first: the instance that lost the race
  // finds the work done. It MUST NOT write then. The winner stored the fingerprint, or the next start does.
  for (let attempt = 1; ; attempt++) {
    try {
      if (await upToDate(db, authOptions)) {
        if (attempt === 1) await storeFingerprint(db, fingerprint);
        return;
      }
      // PGlite and `:memory:` libSQL have one connection, so the migrations MUST run on `trx` too.
      return await db.transaction().execute(async (trx) => {
        if (isPostgres(db)) await lockStart(trx);
        const database = { ...(authOptions.database as object), db: trx };
        await runMigrations(trx, { ...authOptions, database } as BetterAuthOptions);
        await storeFingerprint(trx, fingerprint);
      });
    } catch (error) {
      if (attempt === TRIES || !isBusy(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100 * attempt));
    }
  }
}

/**
 * Waits until no other instance migrates or syncs this Postgres database, and holds the lock until `trx` ends. A
 * transaction lock, because a session lock can outlive its transaction behind a pooler such as PgBouncer.
 */
export const lockStart = (trx: Db) => sql`SELECT pg_advisory_xact_lock(${LOCK})`.execute(trx);

const isBusy = (error: unknown) =>
  String((error as { code?: unknown } | undefined)?.code).startsWith("SQLITE_BUSY");

async function upToDate(db: Db, authOptions: BetterAuthOptions) {
  if ((await migrator(db).getMigrations()).some((m) => !m.executedAt)) return false;
  const auth = await authMigrations(authOptions);
  return !auth.toBeCreated.length && !auth.toBeAdded.length && !auth.toBeAddedIndexes.length;
}

async function runMigrations(db: Db, authOptions: BetterAuthOptions) {
  const { error } = await migrator(db).migrateToLatest();
  if (error) throw error;

  await (await authMigrations(authOptions)).runMigrations();
}

// better-auth 1.7 creates an array field as `text` on SQLite, then warns that the column is not JSON.
const ARRAY_AS_TEXT = /Expected (string|number)\[\] but got text\.$/i;

/** The better-auth migrations. Every other message goes to the logger of `authOptions`. */
function authMigrations(authOptions: BetterAuthOptions) {
  const logger = createLogger(authOptions.logger);
  return getMigrations({
    ...authOptions,
    logger: {
      ...authOptions.logger,
      log: (level, message, ...args) => {
        if (!ARRAY_AS_TEXT.test(message)) logger[level](message, ...args);
      },
    },
  });
}
