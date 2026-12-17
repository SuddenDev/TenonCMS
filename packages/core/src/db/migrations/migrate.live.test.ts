import pg from "pg";
import { sql } from "kysely";
import { expect, it } from "vitest";
import { createDb, type DatabaseOptions } from "../create-db.ts";
import { postgres } from "../../integrations/postgres/index.ts";
import { migrate } from "./migrate.ts";
import { syncLocalized } from "./sync-localized.ts";

// Runs only against a real Postgres server, where connections run in parallel. The URL's user MUST be allowed to
// create databases: POSTGRES_TEST_URL=postgres://user@localhost:5432/postgres npx vitest run migrate.live
const url = process.env.POSTGRES_TEST_URL;

const live = it.skipIf(!url || process.env.CMS_TEST_DB);

/** Runs `test` with the options of four instances on one fresh database. */
async function withInstances(test: (databases: DatabaseOptions[]) => Promise<void>) {
  const name = `cms_race_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client(url);
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const target = new URL(url!);
  target.pathname = `/${name}`;
  const databases = Array.from({ length: 4 }, () => postgres(target.href));

  try {
    await test(databases);
  } finally {
    await Promise.all(databases.map((d) => d.pool.end()));
    await admin.query(`DROP DATABASE ${name}`);
    await admin.end();
  }
}

live("migrates one fresh database from several instances at once", { timeout: 60_000 }, () =>
  withInstances(async (databases) => {
    const results = await Promise.allSettled(
      databases.map((database) => {
        const db = createDb(database);
        return migrate(db, { database: { db, type: "postgres" } });
      }),
    );
    expect(results.filter((r) => r.status === "rejected")).toEqual([]);
  }),
);

live("keeps the drafts when several instances localize a field at once", { timeout: 60_000 }, () =>
  withInstances(async (databases) => {
    const [db, ...others] = databases.map((database) => createDb(database));
    await migrate(db!, { database: { db: db!, type: "postgres" } });
    await syncLocalized(db!, { "collection:pages": null, "collection:posts": null }, "en");
    for (const collection of ["pages", "posts"])
      await sql`INSERT INTO cms_documents (id, collection, data, draft, created_at, updated_at)
        VALUES (${collection}, ${collection}, '{"title":"Live"}', '{"title":"Draft"}', 1, 2)`.execute(
        db!,
      );

    const localized = { "collection:pages": ["title"], "collection:posts": ["title"] };
    await Promise.all([db!, ...others].map((each) => syncLocalized(each, localized, "en")));

    const rows = await db!.selectFrom("cms_document_locales").select(["data", "draft"]).execute();
    expect(rows).toEqual([
      { data: '{"title":"Live"}', draft: '{"title":"Draft"}' },
      { data: '{"title":"Live"}', draft: '{"title":"Draft"}' },
    ]);
  }),
);
