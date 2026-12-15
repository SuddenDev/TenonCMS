import type { BetterAuthOptions } from "better-auth";
import { getAuthTables } from "better-auth/db";
import type { Db } from "../../db/types.ts";
import type { Core } from "../../cms/runtime/types.ts";
import { TABLE_NAMES } from "../format.ts";

// Tenon's tables that a `full` archive leaves out: uploads in progress, edit locks, the schema state, the content
// version and migrations.
const SKIPPED = [
  "cms_uploads",
  "cms_locks",
  "cms_schema_state",
  "cms_meta",
  "cms_kysely_migration",
  "cms_kysely_migration_lock",
];
// better-auth's tables that a `full` archive leaves out: sessions, tokens and counters, and all of OAuth. Its signing
// keys are encrypted with this site's secret, and its clients and consents belong to tokens that stay behind.
const SKIPPED_AUTH = [
  "session",
  "verification",
  "rateLimit",
  "deviceCode",
  "jwks",
  "oauthClient",
  "oauthResource",
  "oauthClientResource",
  "oauthRefreshToken",
  "oauthAccessToken",
  "oauthConsent",
  "oauthClientAssertion",
];
// The skipped tables that point to a user. A token row points to its refresh token and to a session, so it goes first.
const USER_BOUND = [
  "oauthAccessToken",
  "oauthRefreshToken",
  "oauthConsent",
  "session",
  "deviceCode",
];

/**
 * The tables a `full` archive holds besides the content tables: Tenon's `cms_*` tables and better-auth's tables,
 * plugin tables included. Tables of the host are never part of it.
 * @returns The tables with their columns, the user table first, so rows that point to a user insert after it.
 * Postgres' generated `rowid` is left out.
 */
export async function fullTables(core: Core, db: Db) {
  const options = (await core.auth()).options;
  const auth = authTableNames(options);
  const skipped = new Set([...SKIPPED, ...auth.skipped, ...TABLE_NAMES]);
  const tables = (await db.introspection.getTables())
    .filter((t) => (t.name.startsWith("cms_") || auth.kept.has(t.name)) && !skipped.has(t.name))
    .map((t) => ({
      name: t.name,
      columns: t.columns.map((c) => c.name).filter((c) => c !== "rowid"),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [
    ...tables.filter((t) => t.name === auth.user),
    ...tables.filter((t) => t.name !== auth.user),
  ];
}

/**
 * better-auth's tables that point to a user and stay out of a `full` archive: sessions, and with their plugins on
 * device codes and the tokens and consents of OAuth. A full restore empties them, so nobody keeps a session or a
 * connected agent of a user it replaced.
 * @returns The table names, in an order that deletes a row before the rows it points to.
 */
export async function userBoundTables(core: Core, db: Db) {
  const tables = getAuthTables((await core.auth()).options);
  const names = USER_BOUND.map((key) => tables[key]?.modelName).filter(Boolean);
  const existing = new Set((await db.introspection.getTables()).map((t) => t.name));
  return names.filter((n) => existing.has(n));
}

const JSON_TYPES = new Set(["json", "string[]", "number[]"]);

/**
 * better-auth's columns that hold JSON: fields of type `json`, `string[]` and `number[]`. Postgres stores them as `jsonb`
 * and returns them parsed, SQLite stores them as text.
 * @returns The column names per table.
 */
export async function jsonColumns(core: Core) {
  const tables = getAuthTables((await core.auth()).options);
  return new Map(
    Object.values(tables).map((table) => [
      table.modelName,
      new Set(
        Object.entries(table.fields)
          .filter(([, field]) => typeof field.type === "string" && JSON_TYPES.has(field.type))
          .map(([key, field]) => field.fieldName ?? key),
      ),
    ]),
  );
}

function authTableNames(options: BetterAuthOptions) {
  const tables = getAuthTables(options);
  const skipped = new Set(SKIPPED_AUTH.map((key) => tables[key]?.modelName).filter(Boolean));
  const kept = new Set(
    Object.values(tables)
      .map((t) => t.modelName)
      .filter((name) => !skipped.has(name)),
  );
  return { kept, skipped, user: tables.user.modelName };
}
