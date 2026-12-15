import { linkResolveEndpoint } from "../links/endpoints/resolve.endpoint.ts";
import { linkSearchEndpoint } from "../links/endpoints/search.endpoint.ts";
import { adminBrand } from "../admin/merge/merge-options.ts";
import { Hono } from "hono";
import { API_BASE } from "../client/constants.ts";
import type { Core } from "../cms/runtime/types.ts";
import { mediaRoutes } from "../media/endpoints/routes.ts";
import type { Env } from "./middleware/types.ts";
import { withCms } from "./middleware/with-cms.middleware.ts";
import { siteCors } from "./middleware/site-cors.middleware.ts";
import { optionalSession, session, withSession } from "../auth/middleware/session.middleware.ts";
import { providerEndpoint } from "../auth/endpoints/provider.endpoint.ts";
import { discoveryEndpoint } from "../auth/endpoints/discovery.endpoint.ts";
import { oauthChallenge } from "../auth/middleware/challenge.middleware.ts";
import { statusEndpoint } from "../auth/endpoints/status.endpoint.ts";
import { passwordEndpoint } from "../auth/endpoints/password.endpoint.ts";
import { acceptEndpoint } from "../users/endpoints/accept.endpoint.ts";
import { invitesEndpoint } from "../users/endpoints/invites.endpoint.ts";
import { setupEndpoint } from "../users/endpoints/setup.endpoint.ts";
import { sessionHint } from "../auth/middleware/session-hint.middleware.ts";
import { apiKeyReach, csrfUnlessApiKey } from "../auth/middleware/api-key.middleware.ts";
import { apiKeysEndpoint } from "../api-keys/endpoints/api-keys.endpoint.ts";
import { agentTokensEndpoint } from "../agent-tokens/endpoints/agent-tokens.endpoint.ts";
import { connectedAgentsEndpoint } from "../connected-agents/endpoints/connected-agents.endpoint.ts";
import { locksEndpoint } from "../locks/endpoints/locks.endpoint.ts";
import { versionsEndpoint } from "../versions/endpoints/versions.endpoint.ts";
import { pluginMiddleware } from "../plugins/http/collect-middleware.ts";
import { mountRoutes } from "../plugins/http/mount-routes.ts";
import { collectionsRoutes } from "../collections/endpoints/routes.ts";
import { globalsRoutes } from "../globals/endpoints/routes.ts";
import { readEndpoint } from "../schema/endpoints/read.endpoint.ts";
import { schemaJson } from "../schema/config/schema-json.ts";
import { localizationEndpoint } from "../schema/endpoints/localization.endpoint.ts";
import { versionEndpoint } from "../content/endpoints/version.endpoint.ts";
import { enterEndpoint } from "../preview/endpoints/enter.endpoint.ts";
import { exitEndpoint } from "../preview/endpoints/exit.endpoint.ts";
import { adminBarEndpoint } from "../preview/endpoints/admin-bar.endpoint.ts";
import { loadEndpoint } from "../admin/endpoints/load.endpoint.ts";
import { actionEndpoint } from "../admin/endpoints/action.endpoint.ts";
import { noStore } from "./middleware/no-store.middleware.ts";
import { notModifiedRead, readCacheControl } from "./middleware/read-cache.middleware.ts";
import { errorHandler } from "./errors.ts";
import { transferEndpoint } from "../transfer/endpoints/transfer.endpoint.ts";
import { withPermissions } from "../access/permissions.ts";
import { seoRoutes } from "../seo/endpoints/routes.ts";
import { jobsEndpoint } from "../jobs/endpoints/jobs.endpoint.ts";
import { runEndpoint } from "../jobs/endpoints/run.endpoint.ts";
import { scheduleEndpoint } from "../schedule/endpoints/schedule.endpoint.ts";
import { mcpEndpoint } from "../mcp/endpoints/mcp.endpoint.ts";

/**
 * Builds the Hono app behind `cms.fetch`. Open routes mount first and look up no caller. Then `optionalSession` looks
 * up the caller once for everything below it: content reads, then content writes (collections, globals, media) after
 * the plugins' `middleware`, both behind their access rules, and last the routes that need a session. Media routes
 * mount at `/media` when the `media` option is set. `site.url` goes out in `/schema` for the admin's preview. Without
 * an admin (`admin: false`), the admin routes are not mounted and `/schema` has no `admin`. `/mcp`, `/agent-tokens`
 * and `/connected-agents` mount with the routes that need a session, with `mcp` only.
 * `/sitemap.xml`, `/robots.txt`, `/llms.txt` and the two OAuth discovery documents sit at the root, outside `API_BASE`.
 * `readCacheControl()` wraps every route, so each `GET` answer carries `Cache-Control`.
 * @returns The app.
 */
export function createApp(core: Core) {
  const { plugins, admin } = core;
  const media = core.media && mediaRoutes(core);
  const schemaFor = schemaJson(core.schema, {
    media,
    site: core.site.url,
    admin: admin?.descriptor,
    view: admin?.view,
    localization: core.localization,
    roles: core.roles,
    email: !!core.emailTemplates,
    mcp: !!core.mcp,
    permissions: (json, visitor) => withPermissions(core, json, visitor),
  });
  const schemaEndpoint = readEndpoint(schemaFor);
  const collections = collectionsRoutes(core);
  const globals = globalsRoutes(core);

  // Media files look up the caller only when a read rule exists, because pages load many of them.
  const open = new Hono<Env>();
  if (admin) open.get("/admin-brand", (c) => c.json(adminBrand(admin.descriptor)));
  open.route("/", statusEndpoint(core));
  open.route("/", acceptEndpoint(core));
  open.route("/", setupEndpoint(core));
  open.route("/", localizationEndpoint(core.localization));
  open.route("/", versionEndpoint(core));
  mountRoutes(open, plugins, "publicRoutes");
  if (core.jobs.secret) open.route("/", runEndpoint(core, core.jobs.secret));
  if (media) open.route("/media", media.files);
  // Authorized by the signature of its URL alone, so it MUST stay ahead of the CSRF check and the caller lookup.
  if (media) open.route("/media", media.signed);

  const reads = new Hono<Env>();
  if (media) reads.route("/media", media.reads);
  reads.route("/", collections.reads);
  reads.route("/", globals.reads);

  const writes = new Hono<Env>();
  if (media) writes.route("/media", media.writes);
  writes.route("/", collections.writes);
  writes.route("/", globals.writes);
  writes.route("/", scheduleEndpoint(core));

  const signedIn = new Hono<Env>();
  signedIn.route("/", schemaEndpoint);
  signedIn.route("/", enterEndpoint(core));
  signedIn.route("/", exitEndpoint(core));
  if (admin?.bar) signedIn.route("/", adminBarEndpoint(admin.bar, admin.descriptor));
  signedIn.route("/", passwordEndpoint(core));
  signedIn.route("/", invitesEndpoint(core));
  signedIn.route("/", apiKeysEndpoint(core));
  signedIn.route("/", transferEndpoint(core));
  signedIn.route("/", locksEndpoint(core));
  signedIn.route("/", versionsEndpoint(core));
  signedIn.route("/", jobsEndpoint(core));
  if (core.mcp) {
    signedIn.route("/", mcpEndpoint(core, core.mcp, schemaFor));
    signedIn.route("/", agentTokensEndpoint(core));
    signedIn.route("/", connectedAgentsEndpoint(core));
  }
  if (admin) {
    signedIn.route("/", loadEndpoint(core));
    signedIn.route("/", actionEndpoint(core));
  }
  signedIn.route("/", linkSearchEndpoint(core));
  signedIn.route("/", linkResolveEndpoint(core));
  mountRoutes(signedIn, plugins, "routes");
  signedIn.route("/", collections.previews);
  signedIn.route("/", globals.previews);

  const api = new Hono<Env>().basePath(API_BASE);
  api.onError(errorHandler(core));
  api.notFound((c) => c.json({ message: "Not Found" }, 404));

  // A preflight carries no cookies, so CORS MUST answer it before any other middleware.
  api.use(
    siteCors(core.site.url, core.cors),
    withCms(core),
    ...pluginMiddleware(plugins, "publicMiddleware"),
  );
  api.use("/auth/*", sessionHint(core));
  api.use("/invites/accept", sessionHint(core));
  api.use("/setup", sessionHint(core), noStore);
  // These responses hold secrets or the data of one user: invite tokens, a created or rolled API key, a created agent
  // token and the agents a user connected.
  for (const path of ["/invites", "/api-keys", "/agent-tokens", "/connected-agents"]) {
    api.use(path, noStore);
    api.use(`${path}/*`, noStore);
  }
  api.route("/", providerEndpoint(core));
  api.route("/", open);

  api.use("/admin/*", noStore);
  api.use("/admin-bar", noStore);
  api.use("/jobs", noStore);
  api.use("/jobs/*", noStore);
  // Tool results hold drafts and private fields. A 401 tells an agent where its OAuth sign-in starts.
  api.use("/mcp", noStore, oauthChallenge(core));
  // CSRF lets reads through.
  api.use(csrfUnlessApiKey(), optionalSession(core), notModifiedRead(core));
  api.route("/", reads);
  // `use()` MUST get a path when the list MAY be empty.
  api.use("*", ...pluginMiddleware(plugins, "middleware").map(withSession));
  api.route("/", writes);
  api.use(session, apiKeyReach());
  api.route("/", signedIn);

  const app = new Hono<Env>();
  app.onError(errorHandler(core));
  app.notFound((c) => c.json({ message: "Not Found" }, 404));
  app.use(readCacheControl(core));
  app.route("/", seoRoutes(core));
  if (core.mcp && admin) app.route("/", discoveryEndpoint(core));
  app.route("/", api);
  return app;
}
