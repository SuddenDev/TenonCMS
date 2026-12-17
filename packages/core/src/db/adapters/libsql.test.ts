import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Kysely, sql } from "kysely";
import { afterAll, describe, expect, it, vi } from "vitest";
import { libsqlDialect } from "./libsql.ts";

it("rolls back an interactive transaction", async () => {
  const db = new Kysely<any>({ dialect: libsqlDialect({ url: ":memory:" }) });
  await sql`CREATE TABLE t (v TEXT)`.execute(db);
  const failed = db.transaction().execute(async (trx) => {
    await trx.insertInto("t").values({ v: "a" }).execute();
    expect(await trx.selectFrom("t").selectAll().execute()).toEqual([{ v: "a" }]);
    throw new Error("boom");
  });
  await expect(failed).rejects.toThrow("boom");
  expect(await db.selectFrom("t").selectAll().execute()).toEqual([]);
});

// Serverless builds may lack the native binary, which the Node entry of `@libsql/client` loads on import.
it("opens a remote database without the native client", async () => {
  vi.doMock("@libsql/client", () => {
    throw new Error("loaded the native client");
  });
  const execute = vi.fn(async () => ({ rows: [{ n: 1 }], rowsAffected: 0 }));
  vi.doMock("@libsql/client/web", () => ({ createClient: () => ({ execute, close() {} }) }));
  try {
    const db = new Kysely<any>({ dialect: libsqlDialect({ url: "libsql://db.turso.io" }) });
    const { rows } = await sql`SELECT 1 AS n`.execute(db);
    expect(rows).toEqual([{ n: 1 }]);
  } finally {
    vi.doUnmock("@libsql/client");
    vi.doUnmock("@libsql/client/web");
  }
});

describe("with a file that another process writes", () => {
  const dir = mkdtempSync(join(tmpdir(), "tenon-libsql-"));
  const file = join(dir, "cms.db");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /**
   * Keeps a transaction open on the file for `ms`, which writes or reads. File locks do not apply inside one process,
   * so it starts another.
   */
  const lockFile = async (ms: number, begin = "BEGIN IMMEDIATE") => {
    const script = `const db = new (require("node:sqlite").DatabaseSync)(${JSON.stringify(file)});
      db.exec(${JSON.stringify(begin)});
      console.log("locked");
      setTimeout(() => db.exec("COMMIT"), ${ms});`;
    const holder = spawn(process.execPath, ["-e", script]);
    const released = once(holder, "exit");
    await once(holder.stdout, "data");
    return { released };
  };
  const open = (timeout?: number) =>
    new Kysely<any>({ dialect: libsqlDialect({ url: `file:${file}`, timeout }) });
  const write = (db: Kysely<any>) => db.insertInto("t").values({ v: "a" }).execute();
  const writeInTransaction = (db: Kysely<any>) => db.transaction().execute(write);

  it("waits for the lock", async () => {
    const db = open();
    await sql`CREATE TABLE IF NOT EXISTS t (v TEXT)`.execute(db);

    const { released } = await lockFile(200);
    await writeInTransaction(db);
    expect(await db.selectFrom("t").selectAll().execute()).toHaveLength(1);
    await released;
    await db.destroy();
  });

  it("waits with a commit for a read", async () => {
    const db = open();
    await sql`CREATE TABLE IF NOT EXISTS t (v TEXT)`.execute(db);

    const { released } = await lockFile(200, "BEGIN; SELECT * FROM t");
    await writeInTransaction(db);
    await released;
    await db.destroy();
  });

  it.each([
    ["a query", write],
    ["a transaction", writeInTransaction],
  ])("writes again after %s that waited too long", async (_, attempt) => {
    const db = open(1);
    await sql`CREATE TABLE IF NOT EXISTS t (v TEXT)`.execute(db);

    const { released } = await lockFile(200);
    await expect(attempt(db)).rejects.toThrow("database is locked");
    await released;
    await writeInTransaction(db);
    await write(db);
    await db.destroy();
  });
});
