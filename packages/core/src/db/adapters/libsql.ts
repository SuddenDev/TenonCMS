import type { Client, Config, Transaction } from "@libsql/client";
import {
  type DatabaseConnection,
  type Dialect,
  type Driver,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
} from "kysely";

type Connection = DatabaseConnection & { tx?: Transaction };

// SQLite runs DDL in a transaction. Kysely's `SqliteAdapter` says it does not, so its migrator refuses a transaction.
// A `write` transaction takes the database's write lock at `BEGIN`, so `migrate()` runs in one and instances that
// start together on one database migrate one after the other.
class LibsqlAdapter extends SqliteAdapter {
  override get supportsTransactionalDdl() {
    return true;
  }
}

/**
 * A Kysely dialect over our own `@libsql/client`, in the shape of `@libsql/kysely-libsql`.
 * That package pulls a second client and native binary. Transactions are interactive `write` transactions.
 * Each driver opens its own client, so each Kysely instance on `:memory:` gets its own database.
 * A remote URL opens the web client: the Node entry loads the native binary on import, which serverless builds may lack.
 */
export function libsqlDialect(config: Config): Dialect {
  return {
    createAdapter: () => new LibsqlAdapter(),
    createIntrospector: (db) => new SqliteIntrospector(db),
    createQueryCompiler: () => new SqliteQueryCompiler(),
    createDriver: () => driver(config),
  };
}

// How long a write waits for another process or client. The client's option `timeout` overrides it.
const BUSY_MS = 5000;
const RETRY_MS = 25;

// @libsql/client 0.18 cannot recover from a locked file. The failed statement stays open on its connection, and every
// later commit there fails. A failed `COMMIT` even keeps the file locked for every process, also after a reconnect.
// So a commit waits with SQLite's busy timeout. It blocks the thread, but only for the reads of other processes.
// `BEGIN` waits without blocking, because the CMS that holds the lock MAY run in this process, such as after a reload
// of the dev server.
function driver(config: Config): Driver {
  const isFile = config.url?.startsWith("file:") && !config.syncUrl;
  const timeout = config.timeout ?? BUSY_MS;
  let client: Client;

  // Kysely runs one caller at a time on SQLite, so no other query loses its connection.
  const reconnectIfBusy = async (error: unknown) => {
    if (isFile && isBusy(error)) await client.reconnect();
  };

  const begin = async (): Promise<Transaction> => {
    const end = Date.now() + timeout;
    for (;;) {
      try {
        if (isFile) await client.execute("PRAGMA busy_timeout = 0");
        const tx = await client.transaction("write");
        if (isFile) await tx.execute(`PRAGMA busy_timeout = ${Number(timeout)}`);
        return tx;
      } catch (error) {
        await reconnectIfBusy(error);
        if (!isBusy(error) || Date.now() >= end) throw error;
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
  };

  return {
    async init() {
      const remote = /^(libsql|https?|wss?):/.test(config.url);
      const { createClient } = remote
        ? await import("@libsql/client/web")
        : await import("@libsql/client");
      client = createClient({ ...config, timeout });
    },
    async acquireConnection() {
      const connection: Connection = {
        async executeQuery(query) {
          const statement = { sql: query.sql, args: query.parameters as any[] };
          const result = await (connection.tx ?? client).execute(statement).catch(async (error) => {
            if (!connection.tx) await reconnectIfBusy(error);
            throw error;
          });
          return {
            rows: result.rows as any[],
            numAffectedRows: BigInt(result.rowsAffected),
            insertId: result.lastInsertRowid,
          };
        },
        streamQuery() {
          throw new Error("libsql dialect does not support streaming");
        },
      };
      return connection;
    },
    async beginTransaction(connection: Connection) {
      connection.tx = await begin();
    },
    async commitTransaction(connection: Connection) {
      await connection.tx!.commit();
      connection.tx = undefined;
    },
    async rollbackTransaction(connection: Connection) {
      await connection.tx!.rollback();
      connection.tx = undefined;
    },
    async releaseConnection() {},
    async destroy() {
      client.close();
    },
  };
}

const isBusy = (error: unknown) =>
  String((error as { code?: unknown } | undefined)?.code).startsWith("SQLITE_BUSY");
