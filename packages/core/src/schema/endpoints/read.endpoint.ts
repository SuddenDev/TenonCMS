import type { AdminDescriptor } from "../../admin/index.d.ts";
import { Hono } from "hono";
import type { Env } from "../../http/middleware/types.ts";
import type { Localization } from "../../cms/config/options.ts";
import type { Caller } from "../../cms/runtime/types.ts";
import { isObject } from "../condition.ts";
import type { Schema } from "../index.ts";
import type { Role } from "../../users/roles.ts";
import { tableColumns } from "../../collections/config/columns.ts";

/** What `/schema` sends next to the collections and globals. */
type SchemaExtras = {
  media?: { thumbnails: boolean };
  site?: string;
  admin?: AdminDescriptor;
  /** The default `view` of collections: `admin.view`. */
  view?: "pane" | "table";
  localization?: Localization;
  roles: Role[];
  /** Whether email is configured. */
  email: boolean;
  /** Adds what the caller MAY do to a copy of the JSON. */
  permissions?(json: Record<string, any>, visitor: Caller): Promise<unknown>;
};

/**
 * Serves the schema as JSON on `GET /schema`, for the admin. It is serialized once, without hooks or other functions.
 * Each collection gets its resolved `view` and `columns`. With `localization`, it adds the locales and the default
 * locale. `permissions` adds the caller's per request.
 * @returns A Hono sub-app with the one route.
 */
export function readEndpoint(
  schema: Schema,
  { media, site, admin, view = "pane", localization, roles, email, permissions }: SchemaExtras,
) {
  const names = new Map(Object.entries(schema.blocks ?? {}).map(([name, b]) => [b, name]));
  const publicSchema = JSON.parse(JSON.stringify(schema, publicValue(names)));
  for (const kind of ["collections", "globals"] as const)
    for (const [name, entry] of Object.entries(schema[kind] ?? {}))
      if (entry.permalink) publicSchema[kind][name].preview = true;
  for (const [name, entry] of Object.entries(schema.collections ?? {}))
    Object.assign(publicSchema.collections[name], {
      view: entry.view ?? view,
      columns: tableColumns(entry),
    });
  // What the admin needs to know of the media options.
  if (media) publicSchema.media = { thumbnails: media.thumbnails };
  publicSchema.admin = admin;
  if (site) publicSchema.site = site;
  if (localization)
    publicSchema.localization = {
      locales: localization.locales,
      defaultLocale: localization.defaultLocale,
    };
  publicSchema.roles = roles;
  publicSchema.email = email;

  return new Hono<Env>().get("/schema", async (c) =>
    c.json(
      permissions
        ? await permissions(publicSchema, {
            user: c.var.user ?? null,
            apiKey: c.var.apiKey,
            perspective: c.var.perspective,
          })
        : publicSchema,
    ),
  );
}

// Hooks are functions. `JSON.stringify` turns them into `null` inside arrays, so they are dropped here. `access`
// holds functions too; the endpoint sends the caller's permissions instead. `validate` MAY be a Standard Schema object.
// Only the options of a field, block, collection or global are touched: a field, block, tab or fieldset MAY be named
// `hooks`, `access`, `validate`, `preview` or `permalink`. `JSON.stringify` drops other functions itself.
// The admin only needs to know that a preview exists (`preview` or `permalink`), so either form is sent as `true`.
// A shared block is sent once, in `blocks`, and by name everywhere else, so a block inside itself ends.
const publicValue = (names: Map<object, string>) =>
  function (this: any, key: string, value: any) {
    if (typeof this?.type !== "string" && !isObject(this?.fields)) return value;
    if (key === "hooks" || key === "access" || key === "validate") return undefined;
    if (key === "permalink") return undefined;
    if (key === "preview") return !!value || undefined;
    if (this.type === "blocks" && key === "blocks")
      return Object.fromEntries(
        Object.entries(value).map(([k, b]) => [k, names.get(b as object) ?? b]),
      );
    return value;
  };
