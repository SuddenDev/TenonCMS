import type { AdminDescriptor, AdminOptions } from "../../admin/index.d.ts";
import type { Localization } from "../../cms/config/options.ts";
import type { Caller } from "../../cms/runtime/types.ts";
import { isObject } from "../condition.ts";
import type { Schema } from "../index.ts";
import type { RichtextOutput } from "../../richtext/config/output.ts";
import type { Role } from "../../users/roles.ts";
import { tableColumns } from "../../collections/config/columns.ts";

/** What `/schema` sends next to the collections and globals. */
export type SchemaExtras = {
  media?: { thumbnails: boolean };
  site?: string;
  admin?: AdminDescriptor;
  /** The default `view` of collections: `admin.view`. */
  view?: AdminOptions["view"];
  localization?: Localization;
  /** Whether the global `translations` holds the translations of `localization.translations`. */
  translations?: boolean;
  roles: Role[];
  /** Whether email is configured. */
  email: boolean;
  /** What reads return for rich text, so the live preview sends the same. */
  richtext: RichtextOutput;
  /** Whether `/mcp` is on, so the admin offers agent tokens. */
  mcp?: boolean;
};

/** The `/schema` JSON for one caller. */
export type SchemaFor = (visitor: Caller) => Promise<Record<string, any>>;

/**
 * Serializes the schema once, without hooks or other functions, with each collection's resolved `view` and
 * `columns`. With `localization`, it adds the locales, the default locale and the fallback, and `translations: true` when the
 * global `translations` is the built-in one of the translations, not a site's own.
 * @returns The JSON without permissions. `withPermissions()` adds them to a copy per caller.
 * @throws For an option that is not JSON, such as a `BigInt`.
 */
export function schemaJson(
  schema: Schema,
  {
    media,
    site,
    admin,
    view = "default",
    localization,
    translations,
    roles,
    email,
    richtext,
    mcp,
  }: SchemaExtras,
): Record<string, any> {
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
      fallback: localization.fallback,
      ...(translations && { translations: true }),
    };
  publicSchema.roles = roles;
  publicSchema.email = email;
  publicSchema.richtext = richtext;
  if (mcp) publicSchema.mcp = true;

  return publicSchema;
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
