import type { AdminOptions } from "../../admin/index.d.ts";
import type { AuthOptions } from "../../auth/config/options.ts";
import type { EmailOptions } from "../../email/types.ts";
import type { CorsOptions } from "../../http/middleware/site-cors.middleware.ts";
import type { mediaCollection } from "../../media/config/collection.ts";
import type { MediaOptions } from "../../media/config/options.ts";
import type { JobsOptions } from "../../jobs/config/define-task.ts";
import type { WebhooksOptions } from "../../webhooks/types.ts";
import type { CacheOptions } from "../../page-cache/config.ts";
import type { LifecycleHooks } from "../../lifecycle/types.ts";
import type { Plugin } from "../../plugins/index.ts";
import type { settings } from "../../presets/settings.ts";
import type { RoleOptions } from "../../users/roles.ts";
import type { McpOptions } from "../../mcp/tool-access.ts";
import type { DatabaseOptions } from "../../db/create-db.ts";
import type { LlmsOptions, RobotsOptions, SitemapOptions } from "../../seo/config/types.ts";
import type { RichtextOutput } from "../../richtext/config/output.ts";
import type { RichtextOptions } from "../../richtext/config/types.ts";
import type { CheckTranslations, Translations } from "../../translations/types.ts";
import type {
  Block,
  CheckRefs,
  CheckSharedBlocks,
  Collection,
  Global,
  MediaApi,
  RootHooks,
} from "../../schema/index.ts";

export type PopulateOptions = {
  /** Hops resolved by `populate: true`. Default 2. */
  depth?: number;
  /** Limit for HTTP requests. Default 5. The local API has no limit. */
  maxDepth?: number;
};
export type DefaultDepth<P extends PopulateOptions> = P["depth"] extends number ? P["depth"] : 2;

type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (
  k: infer I,
) => void
  ? I
  : never;
/** Ready-made entries for `defineCms({ presets })`, such as `pagesPreset()` from `tenoncms/presets`. */
export type Preset = {
  collections?: Record<string, Collection>;
  globals?: Record<string, Global>;
  blocks?: Record<string, Block>;
};

// Distributes over the items, so an item without the key adds nothing. `unknown` for an empty list, so
// `C & PluginCollections<[]>` is `C`.
type PartOf<L extends readonly Preset[], K extends keyof Preset> = UnionToIntersection<
  L[number] extends infer E ? (E extends { [P in K]?: infer X } ? NonNullable<X> : never) : never
>;
export type PluginCollections<PL extends readonly Preset[]> = PartOf<PL, "collections">;
export type PluginGlobals<PL extends readonly Preset[]> = PartOf<PL, "globals">;
export type PresetBlocks<PR extends readonly Preset[]> = PartOf<PR, "blocks">;

// The `media` collection and `cms.media` exist unless `media: false`.
// Not distributive, and `M = never` (options cast `as never`) counts as no media: otherwise TS2589.
export type MediaCollections<M> = [M] extends [false] ? unknown : { media: MediaCollection };
// Type only: reads compute `url`, and `src` and `srcset` for images. They are not stored and not filterable.
type MediaCollection = {
  fields: (typeof mediaCollection)["fields"] & {
    url: { type: "text"; required: true };
    src: { type: "text" };
    srcset: { type: "text" };
  };
};
export type MediaOf<M> = [M] extends [false] ? {} : { media: MediaApi };

/**
 * Which settings globals `defineCms()` adds. An omitted key is the default from `settings()` in `tenoncms/presets`.
 */
export type SettingsOptions = {
  /** Site title, tagline and favicon. `false` drops it, a `Global` replaces it. Stored as `general`. */
  general?: Global | false;
  /** Search and social defaults. `false` drops it, a `Global` replaces it. Stored as `seo`. */
  seo?: Global | false;
  /**
   * Whether new documents of each localized entry with lists use one structure in every locale. Added with
   * `localization` when such an entry exists. `false` drops it, so the `syncStructure` of the code applies. Stored as
   * `tenon:structure`.
   */
  contentStructure?: false;
};

type Defaults = ReturnType<typeof settings>;
type SettingsGlobal<S, K extends keyof Defaults> = K extends keyof S
  ? [S[K]] extends [false]
    ? unknown
    : { [P in K]: S[K] }
  : { [P in K]: Defaults[K] };

// The settings globals of the instance type. Not distributive, and `S = never` (options cast `as never`) counts as omitted: otherwise TS2589.
export type SettingsGlobals<S> = [S] extends [never]
  ? Defaults
  : [S] extends [false]
    ? unknown
    : [S] extends [undefined]
      ? Defaults
      : SettingsGlobal<S, "general"> & SettingsGlobal<S, "seo">;

// Generic inference skips excess property checks, so an unknown key maps to `never`.
type ExactSettings<S> = [S] extends [never]
  ? unknown
  : [S] extends [object]
    ? { [K in Exclude<keyof S, keyof SettingsOptions>]: never }
    : unknown;

/**
 * Content localization. Collections and globals opt in with `localized: true`; their fields are then localized unless
 * a field sets `localized: false`.
 */
export type LocalizationOptions<L extends string = string, TR = Translations<L>> = {
  /** The locale codes of the site, like `["en", "de"]`. MUST NOT be empty or hold duplicates. */
  locales: readonly L[];
  /** The locale that reads use without a `locale` option, and the one a missing value falls back to. MUST be in `locales`. */
  defaultLocale: NoInfer<L>;
  /** A missing value or locale reads as the default locale's. Default `true`. */
  fallback?: boolean;
  /**
   * How URLs carry the locale. Default `{ prefix: "except-default" }`.
   * - `{ prefix: "except-default" }`: `/de/about`, and `/about` for the default locale.
   * - `{ prefix: "always" }`: `/en/about` and `/de/about`.
   * - `false`: the host routes on its own.
   */
  routing?: { prefix: "except-default" | "always" } | false;
  /**
   * The interface texts of the site, such as "Read more", by group. Editors translate them on the Translations page.
   * Read them with `cms.getGlobal("translations", { locale })`. A text is its code default: a text for the default
   * locale, a text per locale, or `{ label, default }`. A locale without a saved text or code default reads the
   * default locale's text. Adds the global `translations`, so no other global MAY have that name.
   * @example
   * translations: {
   *   general: { label: "General", strings: { readMore: { en: "Read more", de: "Weiterlesen" }, close: "Close" } },
   * }
   */
  translations?: TR;
};

/** The `localization` option with its defaults applied. `cms.localization` reaches browsers, so it has no texts. */
export type Localization<L extends string = string> = Required<
  Omit<LocalizationOptions<L>, "translations">
>;

export type SiteOptions = {
  /**
   * The origin of the public site, like `https://example.com`: no path, query, fragment or credentials. Sitemap and
   * robots URLs and relative preview URLs resolve against it. Without it, they use the request's origin, and the
   * admin's preview its own origin.
   *
   * It is also the default of `auth.baseURL`, the origin of the CMS (API and admin), which better-auth and every
   * link into the admin use. An embedded CMS shares the site's origin, so setting `url` is enough. A frontend on
   * another origin MUST set `auth.baseURL` to the CMS origin too.
   */
  url?: string;
  /** The name of the site. Passkeys, emails, the admin and the admin bar show it. Defaults to `tenoncms`. */
  name?: string;
};

export type CmsOptions<
  C extends Record<string, Collection>,
  G extends Record<string, Global>,
  A extends AuthOptions = {},
  P extends PopulateOptions = {},
  PL extends readonly Plugin[] = [],
  M extends MediaOptions | boolean | undefined = undefined,
  S extends false | SettingsOptions | undefined = undefined,
  L extends string = string,
  B extends Record<string, Block> = {},
  PR extends readonly Preset[] = [],
  R extends RichtextOutput = RichtextOutput,
  TR extends Translations | undefined = undefined,
> = {
  /**
   * Blocks that `blocks` fields name instead of defining them: `blocks: { section: "section" }`. A shared block MAY
   * name itself in its own fields, so its items nest to any depth.
   */
  blocks?: B &
    NoInfer<CheckSharedBlocks<B, C & PluginCollections<PL> & PluginCollections<PR>>> &
    Record<string, Block>;
  // The plain `Record` gives inline hooks a contextual type. Without it, their arguments are implicit `any`.
  collections?: C &
    NoInfer<
      CheckRefs<C, C & PluginCollections<PL> & PluginCollections<PR>, B & PresetBlocks<PR>> &
        Record<string, Collection>
    >;
  globals?: G &
    NoInfer<
      CheckRefs<G, C & PluginCollections<PL> & PluginCollections<PR>, B & PresetBlocks<PR>> &
        Record<string, Global>
    >;
  /**
   * Ready-made collections, globals and blocks, like `[pagesPreset(), stringsPreset({ readMore: "Read more" })]`
   * from `tenoncms/presets`. They merge like the host's own. A name used twice throws, except a block that is
   * defined the same way.
   */
  presets?: PR;
  /**
   * Tiptap extensions for `richtext` fields, keyed by the feature name a field's `allowed` lists. Each has a `schema`
   * that validates writes on the server and a `clientRef()` to the editor's browser code. Plugins add their own.
   */
  richtext?: RichtextOptions & {
    /**
     * What reads return for rich text: `html`, the rendered HTML, or `json`, the stored Tiptap document. A read
     * overrides it with its `richtext` option. Default: `html`.
     */
    output?: R;
  };
  /**
   * The admin's path, branding, custom fields, custom pages and the admin bar. Inline or imported from your own
   * module; check an extracted object with `satisfies AdminOptions` from `tenoncms/admin`. Plugins add their own.
   * `false` serves no admin: no device login, admin bar, admin data in `/schema`, loaders or actions.
   */
  admin?: AdminOptions | false;
  /** Plugins, from `definePlugin()`. Their collections, globals and hooks merge into the instance. */
  plugins?: PL;
  /** Defaults for reads that resolve relations. */
  populate?: P;
  /** The libsql database, or a host-given Kysely dialect. */
  database: DatabaseOptions;
  /** Secret for signing sessions. MUST be at least 32 random characters in production. */
  secret: string;
  // `& AuthOptions` types hook parameters. Inference alone leaves them `any`.
  /** better-auth options. Core owns `database`, `basePath` and `secret`. */
  auth?: A & AuthOptions;
  /** Server-side delivery and authentication email templates. Omitted: sending rejects. */
  email?: EmailOptions;
  /**
   * Extra user roles, keyed by name (`[a-z0-9-]`). `admin` (manages users) and `editor` are built in and MUST NOT
   * be listed. `access` rules name roles: `create: ["admin", "author"]`. Without rules, every role edits all content.
   */
  roles?: Record<string, RoleOptions>;
  /** Hooks for every collection and global. */
  hooks?: RootHooks;
  /**
   * The media library: uploads, the `media` collection, and `image` and `file` fields.
   * - omitted or `true`: files in `./.uploads`, served as originals (`local()` without `images`).
   *   On Cloudflare Workers and in a read-only working directory (serverless functions), omitted means no media library
   *   and `true` throws.
   * - `false`: no media library. Core adds no routes, and `image` and `file` fields throw at startup.
   * - an object: your own storage, limits, images and hooks.
   */
  media?: M;
  /**
   * The settings globals `general` and `seo`, shown on the admin's Settings page.
   * - omitted: both defaults. Without a media library, they leave out `favicon` and `image`.
   * - `false`: neither.
   * - an object: `{ seo: false }` drops one, `{ general: myGlobal }` replaces one (stored under the same name).
   *
   * A collection or global named `general` or `seo` throws while that default is on.
   */
  settings?: S & NoInfer<ExactSettings<S>>;
  /** Content in several languages. Without it, nothing is localized and `localized` options throw. See {@link LocalizationOptions}. */
  localization?: LocalizationOptions<L, TR & NoInfer<CheckTranslations<TR, L>>>;
  /** The public site. See {@link SiteOptions}. */
  site?: SiteOptions;
  /**
   * CORS for pages on another origin: the options of Hono's `cors()`, over core's defaults. The defaults allow the
   * origin of `site.url`, with credentials, `GET` and `POST`, and the request header `content-type`. An `origin`
   * here replaces `site.url`, so list the site too. Without `site.url` and `origin`, no CORS header is sent.
   *
   * It covers only the routes a page calls: the admin bar's, `/localization`, `/collections` and `/globals`. For any
   * other route, add Hono's `cors()` as a plugin's `publicMiddleware`.
   * @example
   * cors: { origin: ["https://www.example.com", "https://staging.example.com"] }
   */
  cors?: CorsOptions;
  /**
   * `/sitemap.xml`: the published documents of every collection with a `permalink`. `entries` merges your own
   * routes. `false` turns it off. A collection opts out with `sitemap: false`.
   */
  sitemap?: SitemapOptions | false;
  /** `/robots.txt`: allows the site and points to the sitemap. `rules` changes the groups. `false` turns it off. */
  robots?: RobotsOptions | false;
  /**
   * `/llms.txt`: the site's title and tagline and its pages, for AI tools. `content` changes the file. `false` turns it
   * off.
   */
  llms?: LlmsOptions | false;
  /**
   * `/_tenon/mcp`: tools for AI agents that act as a signed-in user, with the agent tokens and the sign-in by URL.
   * Off by default. `true` turns it on for every role, `roles` limits which roles MAY use which tools.
   */
  mcp?: McpOptions | boolean;
  /**
   * Background work: tasks that `cms.jobs.queue()` and cron entries queue, and the `secret` of the `/jobs/run` clock
   * route. Plugins add their own tasks.
   */
  jobs?: JobsOptions;
  /** Outgoing webhooks by name: a POST to each after a matching change of published content, sent by the jobs clock. */
  webhooks?: WebhooksOptions;
  /** Keeps rendered HTML in the cache of the host until published content changes. Off by default. */
  cache?: CacheOptions;
} & LifecycleHooks;
