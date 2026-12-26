import type { AdminDescriptor } from "../../../core/src/admin/index.d.ts";
import { ref } from "vue";
import { createClient } from "../../../core/src/client";
import type { Schema } from "../../../core/src/schema";
import type { RichtextOutput } from "../../../core/src/richtext/config/output";
import type { Role } from "../../../core/src/users/roles";

export { SLUG_PATTERN, slugify } from "../../../core/src/helpers/slugify";
export { seoMeta } from "../../../core/src/helpers/seo-meta";
export { CmsError, LOCK_TTL } from "../../../core/src/client";
export type {
  AgentToken,
  ConnectedAgent,
  Lock,
  NewAgentToken,
  Perspective,
  Session,
  Version,
  VersionWithData,
} from "../../../core/src/client";
export type { Block, Data, Field, Fields, Layout, MediaRead } from "../../../core/src/schema";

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
