import type { AdminDescriptor } from "@core/admin/index.d.ts";
import { ref } from "vue";
import { CmsError, createClient } from "@core/client";
import type { Schema } from "@core/schema";
import type { RichtextOutput } from "@core/richtext/config/output";
import type { Role } from "@core/users/roles";

export { SLUG_PATTERN, slugify } from "@core/helpers/slugify";
export { seoMeta } from "@core/helpers/seo-meta";
export { CmsError, LOCK_TTL } from "@core/client";
export type {
  AgentToken,
  ConnectedAgent,
  Lock,
  NewAgentToken,
  Perspective,
  Session,
  Version,
  VersionWithData,
} from "@core/client";
export type { Block, Data, Field, Fields, Layout, MediaRead } from "@core/schema";

const http = createClient<{ schema: Schema }>();
// TypeScript cannot compare the generic options of both clients, so the reads are cast.
const asJson = (options?: object) => ({ richtext: "json", ...options }) as never;

/** The HTTP client of the admin. Its reads return rich text as JSON, because the editor changes it and saves it back. */
export const client: typeof http = {
  ...http,
  find: (name, options) => http.find(name, asJson(options)) as never,
  findOne: (name, options) => http.findOne(name, asJson(options)) as never,
  findById: (name, id, options) => http.findById(name, id, asJson(options)) as never,
  getGlobal: (name, options) => http.getGlobal(name, asJson(options)) as never,
};

/**
 * The collection reads of `client` for a name and options that are built at runtime, e.g. a `where` from the table's
 * filters. The typed reads check their options against a literal schema, which the admin does not have. The server
 * validates them.
 */
export const untypedClient = client as unknown as {
  find(collection: string, options?: object): Promise<Record<string, any>[]>;
  findById(collection: string, id: string, options?: object): Promise<Record<string, any>>;
  count(collection: string, options?: object): Promise<number>;
  countNested(
    collection: string,
    ids: readonly string[],
    options?: object,
  ): Promise<Record<string, number>>;
};

/** The message of a thrown value. */
export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * The messages of a `400` for invalid data, one per field.
 * @returns An empty list for every other error.
 */
export function fieldErrors(e: unknown): string[] {
  const errors: unknown = e instanceof CmsError ? e.body?.errors : undefined;
  return errors && typeof errors === "object" ? Object.values(errors).map(String) : [];
}

export const schema = ref<
  Schema & {
    media?: { thumbnails: boolean };
    site?: string;
    admin?: AdminDescriptor;
    /** `translations`: the global `translations` holds the translations, not a site's own global. */
    localization?: {
      locales: string[];
      defaultLocale: string;
      /** Whether the site shows the default language where a translation is missing. */
      fallback?: boolean;
      translations?: boolean;
    };
    roles?: Role[];
    email?: boolean;
    /** What reads return for rich text on the site. */
    richtext?: RichtextOutput;
    /** Whether the user's role MAY use the MCP endpoint, so the account settings offer agent tokens. */
    mcp?: boolean;
    /** The background tasks the user MAY see. Empty without any. */
    jobs?: { name: string; description: string }[];
  }
>({});
