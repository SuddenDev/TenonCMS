import type { CmsUser } from "../../admin/index.d.ts";
import type { ApiKeyCaller } from "../../api-keys/types.ts";
import type { OAuthBinding } from "../../auth/oauth-binding.ts";
import type { AdminRuntime } from "../../admin/merge/merge-options.ts";
import type { RichtextOutput } from "../../richtext/config/output.ts";
import type { RichtextRegistration } from "../../richtext/config/types.ts";
import type { Localization } from "../config/options.ts";
import type { TranslationTexts } from "../../translations/types.ts";
import type { MediaCore } from "../../media/runtime/create-media-core.ts";
import type { EmailApi, EmailTemplates } from "../../email/types.ts";
import type { CorsOptions } from "../../http/middleware/site-cors.middleware.ts";
import type { Role } from "../../users/roles.ts";
import type { McpOptions } from "../../mcp/tool-access.ts";
import { type Plugin } from "../../plugins/index.ts";
import { type Fields, type LocalApi, type RootHooks, type Schema } from "../../schema/index.ts";
import type { BetterAuthOptions } from "better-auth";
import type { Db } from "../../db/types.ts";
import type { Perspective } from "../../db/queries/document-sql.ts";
import type { TransactionLifetime } from "./transaction.ts";
import type { LlmsOptions, RobotsOptions, SitemapOptions } from "../../seo/config/types.ts";
import type { ResolvedJobs } from "../../jobs/config/resolve-jobs.ts";
import type { ResolvedWebhooks } from "../../webhooks/config/resolve-webhooks.ts";
import type { LifecycleHooks } from "../../lifecycle/types.ts";

/**
 * The internal context of one `defineCms()` instance. It is not public.
 * The local API, hooks and HTTP routes read the schema, hooks, defaults, database, auth and media from it.
 */
export type Core = {
  /** The host's schema with the plugins' collections and globals. */
  schema: Required<Schema>;
  /** The JSON of `/schema`, without the permissions of a caller. */
  schemaJson: Record<string, any>;
  plugins: readonly Plugin[];
  rootHooks: RootHooks;
  /** The `populate` config with defaults. */
  populate: { depth: number; maxDepth: number };
  /** Connects and migrates on the first call. */
  db: () => Promise<Db>;
  /** Creates better-auth on the first call. */
  auth: () => Promise<{ handler(request: Request): Promise<Response>; options: BetterAuthOptions }>;
  /**
   * The issuer and the resource of core's OAuth server, or `undefined` without one: `mcp` off, no admin, or no
   * fixed origin.
   */
  oauth: () => Promise<OAuthBinding | undefined>;
  /** The `secret` option. It signs the part URLs of an agent's upload, and MUST NOT leave the server. */
  secret: string;
  /**
   * Seeds the origin of better-auth's calls without a request. In development without a base URL, better-auth MUST
   * have one before such a call. The first origin stays.
   */
  bindOrigin: (origin: string) => void;
  /** The name of better-auth's session cookie, without the secure prefix. */
  sessionCookie: string;
  /** The session of a request's headers, or `null`. */
  getSession: (headers: Headers) => Promise<{ user: CmsUser } | null>;
  /** The key of an API key's secret, or `null` for a key that is not valid. */
  getApiKey: (key: string) => Promise<ApiKeyCaller | null>;
  /** The user of an agent token, or `null` for a token that is not valid or whose user is gone or deactivated. */
  getAgentUser: (token: string) => Promise<CmsUser | null>;
  /**
   * The user of an OAuth access token, or `null` for a token that is not valid, whose user is gone or deactivated,
   * and without OAuth.
   */
  getOAuthUser: (token: string) => Promise<CmsUser | null>;
  /**
   * The local API of a scope. It sits on `Core`, so operations can create nested APIs for hooks without importing
   * every operation, which would be an import cycle.
   */
  localApi: (scope: Scope) => LocalApi;
  /** The `site` option: `url` as an origin, missing without it; `name` defaults to `tenoncms`. */
  site: { url?: string; name: string };
  /** `cache.maxAge`: the seconds a cache MAY reuse an answer while published content stays the same. Missing without `cache`. */
  cacheMaxAge?: number;
  /** The `cors` option: Hono's `cors()` options over core's defaults. Missing without it. */
  cors?: CorsOptions;
  /** The `localization` option with defaults. Missing without it. */
  localization?: Localization;
  /** The resolved `media` option. Missing without it. */
  media?: MediaCore;
  /** The rich text extensions of the plugins and the host, by feature name. Writes validate against them. */
  richtext: Record<string, RichtextRegistration>;
  /** What a read without its own `richtext` option returns for rich text. */
  richtextOutput: RichtextOutput;
  /** Instance-owned server-side delivery. Rejects without email configuration. */
  email: EmailApi;
  /** The built-in email templates with the host's replacements. Missing without email configuration. */
  emailTemplates?: EmailTemplates;
  /** The built-in roles, then the host's. */
  roles: Role[];
  /** Whether the built-in `tenon:structure` global holds the default sync state of each entry. */
  structureSettings: boolean;
  /** The interface texts of `localization.translations`, held by the built-in `translations` global. */
  translations: TranslationTexts | undefined;
  /** The `sitemap` option, `{}` by default. `false` turns `/sitemap.xml` off. */
  sitemap: SitemapOptions | false;
  /** The `robots` option, `{}` by default. `false` turns `/robots.txt` off. */
  robots: RobotsOptions | false;
  /** The `llms` option, `{}` by default. `false` turns `/llms.txt` off. */
  llms: LlmsOptions | false;
  /** The `mcp` option: `{}` for `true`, `false` by default. With `false`, `/mcp` is not mounted. */
  mcp: McpOptions | false;
  /**
   * The merged tasks and cron entries. `wake(at)` tells the host's clock that a job is due at `at` (epoch
   * milliseconds). The default does nothing.
   */
  jobs: ResolvedJobs & { wake: (at: number) => void };
  /** The checked `webhooks` option, `{}` without it. */
  webhooks: ResolvedWebhooks;
  /** The host's `seed`, `onInit`, `afterImport` and `afterError`. Plugins hold their own. */
  lifecycle: LifecycleHooks;
  /**
   * The localized keys of every `collection:<name>` / `global:<name>` (`null` when not localized), the default
   * locale, and the fields of each entry. Stored rows are synced to it at startup. `renamed` maps the old id of a
   * built-in target to its new one, for rows and archives of older versions.
   */
  localized: {
    current: Record<string, string[] | null>;
    defaultLocale: string;
    fields: Record<string, Fields>;
    renamed: Record<string, string>;
  };

  /**
   * The admin's path and the merged admin registrations of the plugins and the host: the `/schema` descriptor, the
   * loaders, and the bar. Missing with `admin: false`, which mounts no admin route. `admin.bar` is `false` with
   * `admin: { adminBar: false }`, which mounts no `/admin-bar` route.
   */
  admin?: AdminRuntime;
};
export type Stage = keyof RootHooks;

export type { Perspective } from "../../db/queries/document-sql.ts";

/** Who calls over HTTP or `withSession()`: a session's user, an API key, or neither. */
export type Caller = { user: CmsUser | null; apiKey?: ApiKeyCaller; perspective: Perspective };

/** One call of the local API. Calls from inside a hook share a transaction lifetime, `user` and `context`. */
export type Scope = {
  transaction?: TransactionLifetime;
  user: CmsUser | null;
  /** The API key of the call. A key caller has no `user`. */
  apiKey?: ApiKeyCaller;
  context: Record<string, unknown>;
  // True inside a hook: the call keeps `context` and runs no `afterError` of its own.
  nested: boolean;
  /** Default: `published`. */
  perspective?: Perspective;
  /** The locale of the call. Default: `localization.defaultLocale`. Missing without `localization`. */
  locale?: string;
  /** Whether a missing value or locale reads as the default locale's. Default: `localization.fallback`. */
  fallback?: boolean;
  /** Skips the access rules: server code and the `cms` of hooks. HTTP and `withSession()` MUST NOT set it. */
  overrideAccess: boolean;
};
/** The scope hooks and nested calls get, with its bound API. */
export type Inner = Scope & { cms: LocalApi };
