import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "kysely";
import { describe, expect, it, vi } from "vitest";
import type { BetterAuthOptions } from "better-auth";
import { onPglite, recorded, testDatabase } from "../../tests/setup.ts";
import { createDb } from "../create-db.ts";
import type { Db } from "../types.ts";
import { libsql } from "../../integrations/libsql/index.ts";
import { migrate } from "./migrate.ts";
import { migrator } from "./cms.ts";

it("runs CMS migrations once", async () => {
  const db = createDb(testDatabase());
  const auth = { database: { db, type: onPglite ? ("postgres" as const) : ("sqlite" as const) } };
  await migrate(db, auth);
  await migrate(db, auth);
  const { rows } = await (
    onPglite
      ? sql<{
          name: string;
        }>`SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema()
        UNION SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()`
      : sql<{ name: string }>`SELECT name FROM sqlite_master`
  ).execute(db);
  expect(rows.map((r) => r.name)).toEqual(
    expect.arrayContaining([
      "cms_documents",
      "cms_globals",
      "cms_documents_collection_idx",
      "cms_kysely_migration",
      "cms_uploads",
      "cms_media_key_idx",
      "cms_document_locales",
      "cms_global_locales",
      "cms_schema_state",
      "cms_document_locales_locale_idx",
      "cms_invites",
      "cms_invites_email_idx",
      "cms_invites_token_idx",
    ]),
  );
});

describe("fingerprint", () => {
  const options = (db: Db, rest: Partial<BetterAuthOptions> = {}): BetterAuthOptions => ({
    ...rest,
    database: { db, type: onPglite ? "postgres" : "sqlite" },
  });
  const plugin = (schema: NonNullable<BetterAuthOptions["plugins"]>[number]["schema"]) => ({
    plugins: [{ id: "tags", schema }],
  });
  const tag = plugin({ tag: { fields: { name: { type: "string" } } } });
  const columns = async (db: Db, name: string) =>
    (await db.introspection.getTables()).find((t) => t.name === name)?.columns.map((c) => c.name);
  const stored = async (db: Db) =>
    (await db.selectFrom("cms_meta").select("value").where("key", "=", "migrations").execute())[0]
      ?.value;
  function open() {
    const { database, statements } = recorded(testDatabase());
    return { db: createDb(database), statements };
  }

  it("makes a run on an up-to-date database one read", async () => {
    const { db, statements } = open();
    await migrate(db, options(db, tag));
    statements.length = 0;
    await migrate(db, options(db, tag));
    expect(statements).toHaveLength(1);
  });

  it("is stored for a database that an older version migrated", async () => {
    const { db, statements } = open();
    await migrate(db, options(db));
    await db.deleteFrom("cms_meta").execute();
    await migrate(db, options(db));
    statements.length = 0;
    await migrate(db, options(db));
    expect(statements).toHaveLength(1);
  });

  it.each<[string, Partial<BetterAuthOptions>, string, string]>([
    ["a plugin", tag, "tag", "name"],
    ["a user field", { user: { additionalFields: { city: { type: "string" } } } }, "user", "city"],
    ["a renamed table", { user: { modelName: "people" } }, "people", "email"],
    ["a renamed column", { user: { fields: { name: "full_name" } } }, "user", "full_name"],
  ])("changes with %s", async (_, change, table, column) => {
    const { db } = open();
    await migrate(db, options(db));
    await migrate(db, options(db, change));
    expect(await columns(db, table)).toContain(column);
  });

  it("changes with an index", async () => {
    const { db } = open();
    await migrate(db, options(db, tag));
    const indexed = plugin({
      tag: {
        fields: { name: { type: "string" } },
        indexes: [{ name: "tag_by_name", fields: ["name"] }],
      },
    });
    await migrate(db, options(db, indexed));
    const { rows } = await (
      onPglite
        ? sql`SELECT indexname FROM pg_indexes WHERE indexname = 'tag_by_name'`
        : sql`SELECT name FROM sqlite_master WHERE name = 'tag_by_name'`
    ).execute(db);
    expect(rows).toHaveLength(1);
  });

  it("runs the full check when the stored one is another version's", async () => {
    const { db } = open();
    await migrate(db, options(db, tag));
    await sql`DROP TABLE tag`.execute(db);
    await db.updateTable("cms_meta").set({ value: "other" }).execute();
    await migrate(db, options(db, tag));
    expect(await columns(db, "tag")).toContain("name");
  });

  it("is not stored by a run that fails", async () => {
    const { db } = open();
    await migrate(db, options(db));
    const before = await stored(db);
    const broken = plugin({ tag: { fields: { name: { type: "nope" as never } } } });
    await expect(migrate(db, options(db, broken))).rejects.toThrow("nope");
    expect(await stored(db)).toBe(before);
    expect(before).toBeDefined();
  });
});

// The SQLite migrations ran on databases before Postgres had any, so only they upgrade old rows.
it.skipIf(onPglite)("backfills published_at with updated_at", async () => {
  const db = createDb(libsql(":memory:"));
  const { error } = await migrator(db).migrateTo("003_cms_media_key");
  if (error) throw error;
  await sql`INSERT INTO cms_documents (id, collection, data, created_at, updated_at)
    VALUES ('a', 'posts', '{}', 1, 2)`.execute(db);
  await sql`INSERT INTO cms_globals (name, data, created_at, updated_at)
    VALUES ('site', '{}', 3, 4)`.execute(db);
  await migrate(db, { database: { db, type: "sqlite" } });
  const docs = await sql<{
    published_at: number;
    draft: string | null;
  }>`SELECT published_at, draft FROM cms_documents`.execute(db);
  expect(docs.rows).toEqual([{ published_at: 2, draft: null }]);
  const globals = await sql`SELECT published_at, draft FROM cms_globals`.execute(db);
  expect(globals.rows).toEqual([{ published_at: 4, draft: null }]);
});

it.skipIf(onPglite)("adds the authors of a document, empty for existing rows", async () => {
  const db = createDb(libsql(":memory:"));
  const { error } = await migrator(db).migrateTo("006_cms_invites");
  if (error) throw error;
  await sql`INSERT INTO cms_documents (id, collection, data, created_at, updated_at)
    VALUES ('a', 'posts', '{}', 1, 2)`.execute(db);
  await migrate(db, { database: { db, type: "sqlite" } });
  const docs = await sql`SELECT created_by, updated_by FROM cms_documents`.execute(db);
  expect(docs.rows).toEqual([{ created_by: null, updated_by: null }]);
});

// better-auth creates an array field as `text` on SQLite and then warns that the column is not JSON.
it.skipIf(onPglite)(
  "drops the warning about array fields on SQLite and keeps the others",
  async () => {
    const db = createDb(libsql(":memory:"));
    const log = vi.fn();
    const auth = (count: "string" | "number") => ({
      database: { db, type: "sqlite" as const },
      logger: { log },
      plugins: [
        {
          id: "tags",
          schema: {
            tag: { fields: { names: { type: "string[]" as const }, count: { type: count } } },
          },
        },
      ],
    });
    await migrate(db, auth("string"));
    await migrate(db, auth("number"));

    const warnings = log.mock.calls.map(([, message]) => String(message));
    expect(warnings.filter((message) => message.includes("names"))).toEqual([]);
    expect(warnings.some((message) => message.includes("Field count in table tag"))).toBe(true);
  },
);

// Serverless functions start several instances on one Turso database. A file shows the same race in one process.
it.skipIf(onPglite).each([
  ["fresh", false],
  ["migrated, but without a fingerprint", true],
])("starts several instances at once on one libSQL database: %s", async (_, migrated) => {
  const dir = mkdtempSync(join(tmpdir(), "tenon-migrate-"));
  const open = () => createDb(libsql(`file:${join(dir, "cms.db")}`));
  const run = (db: Db) => migrate(db, { database: { db, type: "sqlite" } });
  const dbs = Array.from({ length: 4 }, open);
  try {
    if (migrated) {
      const first = open();
      dbs.push(first);
      await run(first);
      await first.deleteFrom("cms_meta").execute();
    }
    const results = await Promise.allSettled(dbs.slice(0, 4).map(run));
    expect(results.filter((r) => r.status === "rejected")).toEqual([]);
  } finally {
    await Promise.all(dbs.map((db) => db.destroy()));
    rmSync(dir, { recursive: true, force: true });
  }
});
