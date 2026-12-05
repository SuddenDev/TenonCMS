import pg from "pg";
import { expect, it } from "vitest";
import type { DatabaseOptions } from "../../db/create-db.ts";
import { defineCms } from "../../index.ts";
import { postgres } from "../../integrations/postgres/index.ts";
import { admin, base, fastAuth, testDatabase, withAdmin } from "../../tests/setup.ts";

// Runs only against a real Postgres server: PGlite sends a JS array to `jsonb` as JSON, `pg` as a Postgres array. The
// URL's user MUST be allowed to create databases: POSTGRES_TEST_URL=postgres://user@localhost:5432/postgres npx vitest run import.live
const url = process.env.POSTGRES_TEST_URL;

const auth = {
  ...fastAuth,
  user: {
    additionalFields: {
      tags: { type: "string[]", required: false },
      prefs: { type: "json", required: false },
    },
  },
} as const;
const editor = { email: "e@b.co", password: "password123", name: "E", role: "editor" };
const fields = { tags: ["a", "b"], prefs: { theme: "dark", sizes: [1, 2] } };

it.skipIf(!url || process.env.CMS_TEST_DB)(
  "moves a full archive from SQLite to Postgres, to Postgres again and back",
  { timeout: 60_000 },
  async () => {
    const root = new pg.Client(url);
    await root.connect();
    const names = [1, 2].map(() => `cms_transfer_${crypto.randomUUID().replaceAll("-", "")}`);
    const databases: ReturnType<typeof postgres>[] = [];
    try {
      for (const name of names) {
        await root.query(`CREATE DATABASE ${name}`);
        const target = new URL(url!);
        target.pathname = `/${name}`;
        databases.push(postgres(target.href));
      }
      const withFields = (database: DatabaseOptions) =>
        withAdmin(defineCms({ ...base, database, auth }));
      const a = await withFields(testDatabase());
      await a.create({ ...editor, data: fields });
      const old = await a.client.apiKeys.create({ name: "Old", permissions: {} });
      await a.client.apiKeys.revoke(old.id);
      const keys = await a.client.apiKeys.list();

      let from = a;
      for (const database of [...databases, testDatabase()]) {
        const to = await withFields(database);
        const archive = await new Response(await from.cms.export({ scope: "full" })).blob();
        await to.cms.import(archive, { mode: "replace" });

        await to.client.signIn({ email: admin.email, password: admin.password });
        expect(await to.client.apiKeys.list()).toEqual(keys);
        await to.client.signIn({ email: editor.email, password: editor.password });
        expect(await to.client.getSession()).toMatchObject({ user: fields });
        from = to;
      }
    } finally {
      for (const database of databases) await database.pool.end();
      for (const name of names) await root.query(`DROP DATABASE IF EXISTS ${name}`);
      await root.end();
    }
  },
);
