import { checkRichtextConfig } from "../richtext/config/check-config.ts";
import { defaultRichtextOutput, type RichtextOutput } from "../richtext/config/output.ts";
import { mergeRichtext } from "../richtext/config/merge-richtext.ts";
import { mergeAdmin } from "../admin/merge/merge-options.ts";
import { consola } from "consola";
import { createApp } from "../http/index.ts";
import { caller } from "../auth/get-caller.ts";
import { isDevelopment } from "../auth/config/base-url.ts";
import { sessionCookieName } from "../auth/session-cookie.ts";
import { resolvePageCache, type PageCacheSettings } from "../page-cache/config.ts";
import { createMediaCore } from "../media/runtime/create-media-core.ts";
import type { MediaOptions } from "../media/config/options.ts";
import { type Plugin } from "../plugins/index.ts";
import type { Block, Collection, Global, Schema } from "../schema/index.ts";
import type { Api } from "./api/types.ts";
import type { CmsInstance } from "./instance.ts";
import { createLocalApi } from "./api/create-local-api.ts";
import type { AuthOptions } from "../auth/config/options.ts";
import type {
  CmsOptions,
  DefaultDepth,
  Localization,
  MediaCollections,
  MediaOf,
  PluginCollections,
  PluginGlobals,
  PopulateOptions,
  Preset,
  PresetBlocks,
  SettingsGlobals,
  SettingsOptions,
} from "./config/options.ts";
import { mergePlugins } from "./config/merge-plugins.ts";
import { mergePresets } from "./config/merge-presets.ts";
import { createSiteSettings } from "./config/site-settings.ts";
import { schemaJson } from "../schema/config/schema-json.ts";
import { checkSchema } from "../schema/validation/check-schema.ts";
import { linkBlocks } from "../schema/config/link-blocks.ts";
import type { LinkedOwners } from "../schema/inference/linked.ts";
import { defaultMedia } from "tenoncms/media/default";
import { mediaCollection } from "../media/config/collection.ts";
import { localizedKeys } from "../schema/traversal/localized-fields.ts";
import { createRuntime } from "./runtime/create-runtime.ts";
import { requireConfig } from "./config/require-config.ts";
import type { DatabaseOptions } from "../db/create-db.ts";
import type { Caller, Core } from "./runtime/types.ts";
import { outerScope } from "./runtime/operation-context.ts";
import { createEmail } from "../email/create-email.ts";
import { emailTemplates } from "../email/templates.ts";
import { normalizeRoles } from "../users/roles.ts";
import { checkAccess, checkRoles } from "../access/check-access.ts";
import { checkMcpOptions } from "../mcp/tool-access.ts";
import { resolveJobs } from "../jobs/config/resolve-jobs.ts";
import { scheduleTasks } from "../schedule/tasks.ts";
import { runJobs } from "../jobs/operations/run-jobs.operation.ts";
import { sitemapEntries } from "../seo/sitemap-entries.ts";
import { resolveWebhooks } from "../webhooks/config/resolve-webhooks.ts";
import { webhookTasks } from "../webhooks/tasks.ts";
import { reportError, runInit, runSeeds } from "../lifecycle/run-lifecycle.ts";
import { usersApi } from "../users/api.ts";
import { requireSignInMethod } from "../auth/config/sign-in-methods.ts";
import type { Translations, TranslationsGlobals } from "../translations/types.ts";
import {
  addTranslationsGlobal,
  resolveTranslations,
} from "../translations/config/translations-global.ts";

/**
 * Creates a CMS instance.
 * Export it as the default export of `tenon.config.ts` to bootstrap the CMS:
 * The returned object is the local API for server code. Nothing connects until the first call.
 *
 * @example
 *   ```ts
 * import { defineCms } from "tenoncms";
 *
 * export default defineCms({
 *   // your CMS configuration here
 * });
 * ```
 */
export function defineCms<
  const C extends Record<string, Collection> = {},
  const G extends Record<string, Global> = {},
  const A extends AuthOptions = {},
  const P extends PopulateOptions = {},
  const PL extends readonly Plugin[] = [],
  const M extends MediaOptions | boolean | undefined = undefined,
  const S extends SettingsOptions | false | undefined = undefined,
  const L extends string = never,
  const B extends Record<string, Block> = {},
  const PR extends readonly Preset[] = [],
  const R extends RichtextOutput = "html",
  const TR extends Translations | undefined = undefined,
>({
  database,
  secret,
  auth: host = {} as A,
  email: emailOptions,
  populate: populateOptions = {} as P,
  hooks: rootHooks = {},
  plugins = [] as unknown as PL,
  presets = [] as unknown as PR,
  media: mediaOption,
  settings: settingsOption,
  localization: localizationOption,
  site,
  cors,
  richtext: richtextOption,
  admin,
  roles: roleOptions,
  sitemap = {},
  robots = {},
  llms = {},
  mcp: mcpOption,
  jobs: jobsOption,
  webhooks: webhooksOption,
  cache: cacheOption,
  seed,
  onInit,
  afterImport,
  afterError,
  ...own
}: CmsOptions<C, G, A, P, PL, M, S, L, B, PR, R, TR>) {
  type T = {
    collections?: LinkedOwners<
      C & PluginCollections<PR> & PluginCollections<PL> & MediaCollections<M>,
      B & PresetBlocks<PR>
    >;
    globals?: LinkedOwners<
      G & PluginGlobals<PR> & PluginGlobals<PL> & SettingsGlobals<S> & TranslationsGlobals<TR>,
      B & PresetBlocks<PR>
    >;
  };
  type D = DefaultDepth<P>;

  /* ── Options ───────────────────────────────────────────────────────────────────────── */

  const roles = normalizeRoles(roleOptions);
  const populateOption = {
    depth: populateOptions.depth ?? 2,
    maxDepth: populateOptions.maxDepth ?? 5,
  };
  // `cms.localization` reaches browsers, so the texts stay out of it.
  let localization: Localization<L> | undefined;
  let translationOptions: Translations | undefined;
  if (localizationOption) {
    const { translations, ...options } = localizationOption;
    localization = { fallback: true, routing: { prefix: "except-default" }, ...options };
    translationOptions = translations;
  }
  const translations =
    localization && translationOptions && resolveTranslations(translationOptions, localization);
  const mediaOptions =
    typeof mediaOption === "object"
      ? mediaOption
      : mediaOption !== false
        ? defaultMedia(!!mediaOption)
        : undefined;
  requireConfig({ secret, database, storage: mediaOptions?.storage, siteUrl: site?.url, cors });
  const siteConfig = {
    url: site?.url ? new URL(site.url).origin : undefined,
    name: site?.name ?? "tenoncms",
  };
  requireSignInMethod(host, !!emailOptions);

  /* ── Schema creation + validation ────────────────────────────────────────────────────── */

  const pluginsSchema = mergePlugins(plugins, mergePresets(presets, own));
  const {
    schema: settingsSchema,
    structureSettings,
    renamed,
  } = createSiteSettings(
    pluginsSchema,
    settingsOption,
    !!mediaOptions,
    !!localization,
    !!translations,
  );
  if (translations)
    addTranslationsGlobal(settingsSchema, translations, localization!.defaultLocale);
  const mediaSchema = mediaOptions
    ? { collections: { media: { ...mediaCollection, access: mediaOptions.access } } }
    : undefined;
  const schema = linkBlocks({
    ...settingsSchema,
    collections: { ...settingsSchema.collections, ...mediaSchema?.collections },
  });

  // check if the schema is valid before proceeding
  checkSchema(schema, populateOption, localization);
  checkAccess(schema, roles);
  const webhooks = resolveWebhooks(webhooksOption, schema);
  const jobs = resolveJobs(plugins, jobsOption, roles, {
    ...scheduleTasks,
    ...(Object.keys(webhooks).length ? webhookTasks(webhooks) : {}),
  });

  const richtext = mergeRichtext(plugins, richtextOption);
  const richtextOutput = defaultRichtextOutput(richtextOption?.output);
  checkRichtextConfig(schema, richtext);
  const adminRuntime =
    admin === false ? undefined : mergeAdmin(plugins, admin, siteConfig.name, richtext);
  const sessionCookie = sessionCookieName(host.advanced);
  const pageCache = resolvePageCache(cacheOption, adminRuntime?.path ?? false, sessionCookie);
  const knownRoles = new Set(roles.map((r) => r.name));
  for (const [key, { access }] of adminRuntime?.actions ?? [])
    checkRoles(knownRoles, `admin action "${key}"`, { run: access });
  const mcp = mcpOption === true ? {} : mcpOption || false;
  if (mcp) checkMcpOptions(mcp, knownRoles);

  // In development only, because the first line that consola formats on Node costs a cold start several milliseconds.
  if (isDevelopment()) {
    const count = (o: object) => Object.keys(o).length;
    consola
      .withTag("tenon")
      .info(
        `Initialized with ${count(schema.collections)} collection(s), ${count(schema.globals)} global(s)`,
      );
  }

  /* ── Core, Runtime(db, auth) ────────────────────────────────────────────── */

  const entries: Array<[string, Collection | Global]> = [
    ...Object.entries<Collection>(schema.collections).map(([n, e]): [string, Collection] => [
      `collection:${n}`,
      e,
    ]),
    ...Object.entries<Global>(schema.globals).map(([n, e]): [string, Global] => [`global:${n}`, e]),
  ];

  // localization
  const localized = {
    current: Object.fromEntries(
      entries.map(([id, e]) => [id, e.localized ? localizedKeys(e) : null]),
    ),
    defaultLocale: localization?.defaultLocale ?? "",
    fields: Object.fromEntries(entries.map(([id, e]) => [id, e.fields])),
    renamed,
  };

  // email service
  const email = createEmail(emailOptions);

  // auth
  const coreAuth = {
    email: emailOptions && { api: email, templates: emailOptions.templates },
    appName: siteConfig.name,
    siteUrl: siteConfig.url,
    adminPath: adminRuntime?.path,
    roles,
    mcp: !!mcp,
  };

  // media
  const media =
    mediaOptions &&
    createMediaCore(mediaOptions, schema, { siteUrl: siteConfig.url, baseURL: host.baseURL });

  // Here and not with the HTTP app, so an option that is not JSON fails at startup.
  const publicSchema = schemaJson(schema, {
    // Without `media.images`, the admin makes its own previews.
    media: media && { thumbnails: !media.images },
    site: siteConfig.url,
    admin: adminRuntime?.descriptor,
    view: adminRuntime?.view,
    localization,
    translations: !!translations,
    roles,
    email: !!emailOptions,
    richtext: richtextOutput,
    mcp: !!mcp,
  });

  /**
   * The part of an instance bound to one database: connection, auth and the HTTP app. `app()` builds the app on its
   * first call, because the instance of a `durableObject()` config never serves a request.
   */
  function bindDatabase(database: DatabaseOptions, wake: (at: number) => void = () => {}) {
    const {
      db: connect,
      auth,
      oauth,
      sessionCookie,
      getSession,
      getApiKey,
      getAgentUser,
      getOAuthUser,
      bindOrigin,
      bindRequest,
    } = createRuntime<A>(database, secret, host, localized, coreAuth);

    // Every query waits for the seeds and `onInit`. They run on `starting`, which reads the database without
    // waiting, or they would wait on themselves.
    let ready: Promise<void> | undefined;
    const start = async () => {
      await connect();
      const cms = starting.localApi(outerScope({ user: null, overrideAccess: true }));
      for (const [source, run] of [
        ["seed", runSeeds],
        ["init", runInit],
      ] as const)
        try {
          await run(starting);
        } catch (error) {
          await reportError(starting, { error, source }, cms);
          throw error;
        }
    };
    const db = async () => {
      await (ready ??= start().catch((error: unknown) => {
        ready = undefined;
        throw error;
      }));
      return connect();
    };

    const core: Core = {
      schema,
      schemaJson: publicSchema,
      plugins,
      rootHooks,
      populate: populateOption,
      localization,
      db,
      auth,
      oauth,
      secret,
      sessionCookie,
      getSession,
      getApiKey,
      getAgentUser,
      getOAuthUser,
      bindOrigin,
      email,
      emailTemplates: emailOptions && { ...emailTemplates, ...emailOptions.templates },
      roles,
      structureSettings,
      translations,
      sitemap,
      robots,
      llms,
      mcp,
      jobs: { ...jobs, wake },
      webhooks,
      localApi: (scope) => createLocalApi(core, scope),
      site: siteConfig,
      cacheMaxAge: pageCache?.maxAge,
      cors,
      media,
      richtext,
      richtextOutput,
      admin: adminRuntime,
      lifecycle: { seed, onInit, afterImport, afterError },
      localized,
    };
    const starting: Core = {
      ...core,
      db: connect,
      localApi: (scope) => createLocalApi(starting, scope),
    };
    let app: ReturnType<typeof createApp> | undefined;
    return { core, auth, bindRequest, app: () => (app ??= createApp(core)) };
  }

  /* ── Instance ──────────────────────────────────────────────────────────────────────── */

  /**
   * The instance for one caller.
   * @param bound The database part from `bindDatabase()`.
   * @param visitor The user or API key hooks get, none for server code, and which version of documents reads return.
   * @param overrideAccess Whether the access rules are skipped: server code skips them, `withSession()` does not.
   */
  function createInstance(
    bound: ReturnType<typeof bindDatabase>,
    visitor: Caller,
    overrideAccess: boolean,
  ): CmsInstance<T, D, L, A, R> {
    const { core, auth, app } = bound;
    const api = createLocalApi(core, outerScope({ ...visitor, overrideAccess })) as unknown as Api<
      T,
      D,
      L,
      R
    >;
    return {
      schema: schema as unknown as T,
      auth,
      populate: populateOption as { depth: D; maxDepth: number },
      richtext: { output: richtextOutput as R },
      localization,
      site: siteConfig,
      adminPath: adminRuntime?.path,
      // The local API is untyped. `Api` adds the schema's types.
      ...api,

      jobs: { ...api.jobs, run: () => runJobs(core) },
      users: usersApi(core, overrideAccess),

      // `<S>(this: S): S` here and on `withSession` avoids TS2589.
      withDrafts<S>(this: S): S {
        return createInstance(bound, { ...visitor, perspective: "drafts" }, overrideAccess) as S;
      },

      async withSession<S>(this: S, request: Request): Promise<S> {
        bound.bindRequest(request);
        return createInstance(bound, await caller(core, request), false) as S;
      },

      sitemap: () => sitemapEntries(core),

      async fetch(request: Request): Promise<Response> {
        bound.bindRequest(request);
        return app().fetch(request);
      },
    };
  }

  const root = (database: DatabaseOptions, wake?: (at: number) => void) =>
    createInstance(bindDatabase(database, wake), { user: null, perspective: "published" }, true);
  const cms = root(database);
  roots.set(cms, { database, copy: root, pageCache, sessionCookie });
  return cms as CmsInstance<T, D, L, A, R> & MediaOf<M>;
}

export type Cms<T extends Schema> = ReturnType<
  typeof defineCms<
    NonNullable<T["collections"]>,
    NonNullable<T["globals"]>,
    {},
    {},
    [],
    undefined,
    false,
    string
  >
>;

// The instance of each `defineCms()` call, mapped to its `database` option, to how it builds a copy on another one and
// to the settings of its page cache.
const roots = new WeakMap<
  object,
  {
    database: DatabaseOptions;
    copy: (database: DatabaseOptions, wake?: (at: number) => void) => object;
    pageCache: PageCacheSettings | undefined;
    sessionCookie: string;
  }
>();

function requireRoot(cms: object) {
  const root = roots.get(cms);
  if (!root)
    throw new Error(
      "tenoncms: expected the instance that `defineCms()` returns, not a copy from `withSession()`, " +
        "`withDrafts()` or `withDatabase()`",
    );
  return root;
}

/**
 * The `database` option of `cms`. An adapter reads its own settings from it.
 * @param cms The instance that `defineCms()` returns, not one from `withSession()`, `withDrafts()` or `withDatabase()`.
 */
export function databaseOf(cms: object): DatabaseOptions {
  return requireRoot(cms).database;
}

/**
 * The settings of the page cache of `cms`, for the code that caches rendered pages outside the CMS.
 * @param cms The instance that `defineCms()` returns, not one from `withSession()`, `withDrafts()` or `withDatabase()`.
 * @returns `undefined` without `cache`: the page cache is off.
 */
export function pageCacheOf(cms: object): PageCacheSettings | undefined {
  return requireRoot(cms).pageCache;
}

/**
 * The name of the session cookie of `cms`, without the secure prefix, for `isAnonymousRequest()` outside the CMS.
 * @param cms The instance that `defineCms()` returns, not one from `withSession()`, `withDrafts()` or `withDatabase()`.
 */
export function sessionCookieOf(cms: object): string {
  return requireRoot(cms).sessionCookie;
}

/**
 * A copy of `cms` on another database, with its own connection, migrations and auth. Schema and options stay shared.
 * The Durable Object adapter binds each object's storage this way.
 * @param cms The instance that `defineCms()` returns, not one from `withSession()` or `withDrafts()`.
 * @param options `wake(at)` runs when a job is queued that is due at `at` (epoch milliseconds), after the write's
 * commit. The Durable Object adapter sets an alarm with it.
 * @returns A server instance, like the one `defineCms()` returns.
 */
export function withDatabase<C extends object>(
  cms: C,
  database: DatabaseOptions,
  { wake }: { wake?: (at: number) => void } = {},
): C {
  return requireRoot(cms).copy(database, wake) as C;
}
