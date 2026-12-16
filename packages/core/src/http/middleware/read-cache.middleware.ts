import type { MiddlewareHandler } from "hono";
import { isAnonymousRequest } from "../../auth/get-caller.ts";
import { API_BASE } from "../../client/constants.ts";
import type { Core } from "../../cms/runtime/types.ts";
import { loadContentVersion } from "../../db/queries/meta/content-version.query.ts";
import { notModified } from "../../media/endpoints/serve-file.ts";
import type { Env } from "./types.ts";

// A cache MAY keep the answer, but MUST ask the CMS before each use, so no visitor gets old content.
const SHARED = "public, max-age=0, must-revalidate";
const PRIVATE = "private, no-store";

/**
 * Sets `Cache-Control` on every `GET` and `HEAD` the app answers without one, errors included, so no shared cache
 * picks a lifetime on its own. It MUST wrap every route.
 *
 * A cache MAY keep only what every visitor gets: a 200 for a request that names no caller and no perspective, of a
 * collection, global or media library without a `read` rule. Everything else is `private, no-store`: the answer for
 * a session, an API key or the preview cookie can hold drafts or fields behind a rule. Such a shared answer also
 * gets the `ETag` of {@link notModifiedRead}.
 * @returns The Hono middleware.
 */
export function readCacheControl(core: Core): MiddlewareHandler<Env> {
  return async (c, next) => {
    await next();
    if (c.req.method !== "GET" && c.req.method !== "HEAD") return;
    if (c.res.headers.has("cache-control")) return;

    const shared =
      openTarget(core, c.req.raw) !== undefined &&
      c.res.status === 200 &&
      !c.var.user &&
      !c.var.apiKey &&
      c.var.perspective === "published";
    c.header("Cache-Control", shared ? SHARED : PRIVATE);
    if (shared && c.var.contentTag) c.header("ETag", c.var.contentTag);
  };
}

/**
 * With the `cache` option, answers a read that every visitor gets of a collection or global with a 304 when its
 * `If-None-Match` matches the content tag, before the read runs. It MUST run before the read routes and after CORS
 * and the plugins' public middleware, so a 304 passes them like every other answer.
 *
 * The tag is read before the read and kept as `contentTag`, so a publish in between gives an old tag, never a new
 * tag on old content.
 * @returns The Hono middleware.
 */
export function notModifiedRead(core: Core): MiddlewareHandler<Env> {
  return async (c, next) => {
    const { cacheMaxAge } = core;
    if (!cacheMaxAge || (c.req.method !== "GET" && c.req.method !== "HEAD")) return next();
    const target = openTarget(core, c.req.raw);
    // A media file has its own tag, and a tag here would cost a query per file.
    if (!target || target.kind === "media") return next();

    const etag = await contentTag(core, cacheMaxAge);
    c.set("contentTag", etag);
    const headers = { etag, "cache-control": SHARED };
    return notModified(c.req.header("if-none-match"), headers) ?? next();
  };
}

/**
 * The collection, global or media library that a request reads, when every visitor gets its answer.
 * @returns `undefined` for a target with a `read` rule, a request that names a caller or a perspective, and a path
 * outside the content routes.
 */
function openTarget(core: Core, request: Request) {
  const target = targetOf(core, new URL(request.url).pathname);
  if (!target || (target.rule !== undefined && target.rule !== true)) return undefined;
  return isAnonymousRequest(request.headers, core.sessionCookie) ? target : undefined;
}

/**
 * A weak tag of everything published reads return. It changes with the content version and every `maxAge` seconds,
 * so an answer that a read hook builds from outside data is never reused for longer than `maxAge`. It also names
 * the default output of rich text, so a change of that option gives new tags.
 */
async function contentTag({ db, richtextOutput }: Core, maxAge: number) {
  const version = await loadContentVersion(await db());
  return `W/"${version}-${Math.floor(Date.now() / 1000 / maxAge)}-${richtextOutput}"`;
}

/**
 * The collection, global or media library that a path reads, and its `read` rule.
 * @returns `undefined` for a path outside the content routes. The rule is `false` for a name the schema does not
 * have, so its answer stays private.
 */
function targetOf(core: Core, path: string) {
  if (!path.startsWith(`${API_BASE}/`)) return undefined;
  const [kind, name = ""] = path.slice(API_BASE.length + 1).split("/");
  const { collections = {}, globals = {} } = core.schema;
  if (kind === "media") return { kind, rule: collections.media?.access?.read };
  if (kind !== "collections" && kind !== "globals") return undefined;

  const entries: Record<string, { access?: { read?: unknown } }> =
    kind === "collections" ? collections : globals;
  return { kind, rule: Object.hasOwn(entries, name) ? entries[name]!.access?.read : false };
}
