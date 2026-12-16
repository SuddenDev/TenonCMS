import type { AuthOptions } from "../auth/config/options.ts";
import type { JobsApi, RunResult } from "../jobs/types.ts";
import type { RichtextOutput } from "../richtext/config/output.ts";
import type { Schema } from "../schema/index.ts";
import type { sitemapEntries } from "../seo/sitemap-entries.ts";
import type { UsersApi } from "../users/types.ts";
import type { Api } from "./api/types.ts";
import type { Localization } from "./config/options.ts";
import type { createRuntime } from "./runtime/create-runtime.ts";

/**
 * What `defineCms()` returns: the local API of schema `T` and the entry points of the host. `D` is the default populate
 * depth, `L` the union of the configured locales, `A` the `auth` option and `R` the default output of rich text.
 *
 * It MUST stay an interface. TypeScript writes an interface by name into declarations. It writes an inferred or aliased
 * object type out in full, with the schema in every method, and runs out of memory.
 */
export interface CmsInstance<
  T extends Schema,
  D extends number,
  L extends string,
  A extends AuthOptions,
  R extends RichtextOutput = "html",
> extends Api<T, D, L, R> {
  schema: T;
  auth: ReturnType<typeof createRuntime<A>>["auth"];
  populate: { depth: D; maxDepth: number };
  /** The `richtext.output` option with its default. */
  richtext: { output: R };
  /** The `localization` option with defaults, or `undefined`. `locales` keeps its literal types. */
  localization: Localization<L> | undefined;
  /** The `site` option: `url` as an origin, `undefined` without it; `name` defaults to `tenoncms`. */
  site: { readonly url?: string; readonly name: string };
  /** The `admin.path` without a trailing slash, `/admin` by default, or `undefined` with `admin: false`. */
  adminPath: string | undefined;

  /**
   * The job queue, and `run()`: one tick of the clock. Call `run()` from the host's trigger, never from a hook.
   * Hooks get `queue()` only, because running jobs inside a hook's open transaction blocks a single-connection
   * database.
   */
  jobs: JobsApi & { run(): Promise<RunResult> };

  /** Invites, creates and recovers users. Server code only: a `withSession()` copy refuses it. */
  users: UsersApi;

  /** Returns a copy whose reads include drafts. */
  withDrafts<S>(this: S): S;

  /**
   * Returns a copy for the session user or API key of `request`, which the access rules check. Reads include drafts
   * with the preview cookie.
   */
  withSession<S>(this: S, request: Request): Promise<S>;

  /**
   * The entries of `/sitemap.xml`, absolute against `site.url`, else as given. Render them with `sitemapXml()` in a
   * route of your own.
   */
  sitemap(): ReturnType<typeof sitemapEntries>;

  /** Handles `/_tenon`, `/sitemap.xml`, `/robots.txt` and `/llms.txt`. Mount it in any framework that speaks Request/Response. */
  fetch(request: Request): Promise<Response>;
}
