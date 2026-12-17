import type { User } from "better-auth";
import { authOptions, type CoreAuth } from "../../auth/config/build-options.ts";
import type { AuthOptions } from "../../auth/config/options.ts";
import { agentTokenUser } from "../../auth/agent-token-caller.ts";
import { oauthUser } from "../../auth/oauth-caller.ts";
import { apiKeyCaller } from "../../auth/api-key-caller.ts";
import { createAuth } from "../../auth/create-auth.ts";
import { sessionCookieName } from "../../auth/session-cookie.ts";
import { developmentRequestOrigin } from "../../auth/config/base-url.ts";
import { oauthOrigin } from "../../auth/config/oauth.ts";
import { oauthBinding } from "../../auth/oauth-binding.ts";
import { createDb, type DatabaseOptions } from "../../db/create-db.ts";
import { migrate } from "../../db/migrations/migrate.ts";
import { syncLocalized } from "../../db/migrations/sync-localized.ts";
import type { Fields } from "../../schema/index.ts";

// Only the migrations see it. It stands for the origin of the first request, which is not known yet.
const MIGRATION_ORIGIN = "http://localhost";

type Session = {
  getSession(context: { headers: Headers }): Promise<{ user: User } | null>;
};

/**
 * Create the database and auth of the CMS. Both are lazy and nothing connects at import time.
 * @param database The libsql url and token, or a Kysely dialect
 * @param secret The secret of better-auth, checked by `defineCms()`
 * @param host The host's better-auth options
 * @param localized The localized keys of every `collection:<name>` / `global:<name>` (`null` when not localized) and the
 * default locale, with the fields of each entry. After the migrations, the stored state is synced to them.
 * `renamed` maps the old ids of built-in targets to their new ones.
 * @param coreAuth Email delivery, the default app name and the roles.
 * @returns `db()` connects and migrates on its first call. `auth()` creates better-auth on its first call.
 * `sessionCookie` is the name of the session cookie, known without better-auth.
 * `getSession()` reads the session of a request's headers. `getApiKey()` verifies an API key. `getAgentUser()`
 * verifies an agent token and loads its user. `getOAuthUser()` does the same for an OAuth access token.
 * `oauth()` gives the issuer and the resource of core's OAuth server, or `undefined` without one.
 * `bindOrigin()` seeds better-auth's development fallback, which its calls without a request need; the first origin
 * stays. `bindRequest()` seeds it from a local request. In development without a base URL, OAuth is bound to the
 * origin of the first request, so an instance of better-auth from before it is built again.
 */
export function createRuntime<A extends AuthOptions>(
  database: DatabaseOptions,
  secret: string,
  host: A,
  localized: {
    current: Record<string, string[] | null>;
    defaultLocale: string;
    fields: Record<string, Fields>;
    renamed: Record<string, string>;
  },
  coreAuth?: CoreAuth,
) {
  // The same promise serves every call, so the database opens and migrates once. A failed attempt is dropped, so the
  // next call tries again.
  let connection: Promise<{ db: ReturnType<typeof createDb> }> | undefined;
  const connect = () =>
    (connection ??= (async () => {
      const db = createDb(database);
      // In development without a base URL, OAuth comes on with the first request. Its tables MUST exist by then.
      await migrate(
        db,
        authOptions(db, secret, host, { ...coreAuth, devOrigin: MIGRATION_ORIGIN }),
      );
      await syncLocalized(
        db,
        localized.current,
        localized.defaultLocale,
        localized.fields,
        localized.renamed,
      );
      return { db };
    })().catch((error: unknown) => {
      connection = undefined;
      throw error;
    }));

  const db = async () => (await connect()).db;

  let authInstance: ReturnType<typeof createAuth<ReturnType<typeof authOptions<A>>>> | undefined;
  // The origin `authInstance` has OAuth for. `undefined` without OAuth.
  let oauthBound: string | undefined;
  let origin: string | undefined;
  let requestOrigin: string | undefined;
  const bindOrigin = (value: string) => {
    if (origin) return;
    origin = value;
    const baseURL = authInstance?.options.baseURL;
    if (!host.baseURL && typeof baseURL === "object") baseURL.fallback ??= value;
  };
  const bindRequest = (request: Request) => {
    if (requestOrigin) return;
    requestOrigin = developmentRequestOrigin(request);
    if (!requestOrigin) return;
    bindOrigin(requestOrigin);
    // An instance from before the first request has no OAuth. The next `auth()` builds one that has.
    if (authInstance && oauthBound !== oauthOrigin(host, coreAuth ?? {}, requestOrigin))
      authInstance = undefined;
  };
  const auth = async () => {
    const { db } = await connect();
    if (authInstance) return authInstance;
    oauthBound = oauthOrigin(host, coreAuth ?? {}, requestOrigin);
    const options = authOptions(db, secret, host, { ...coreAuth, devOrigin: requestOrigin });
    return (authInstance = createAuth(options, origin));
  };
  const oauth = async () => {
    await auth();
    return oauthBound ? oauthBinding(oauthBound) : undefined;
  };

  // `A` hides `getSession` from the type checker, so it is typed here.
  const getSession = async (headers: Headers) =>
    ((await auth()).api as unknown as Session).getSession({ headers });

  const getApiKey = async (key: string) => apiKeyCaller(await auth(), key);
  const getAgentUser = async (token: string) => agentTokenUser(await auth(), token);
  const getOAuthUser = async (token: string) => {
    const bound = await oauth();
    return bound ? oauthUser(await auth(), bound, token) : null;
  };

  return {
    db,
    auth,
    oauth,
    sessionCookie: sessionCookieName(host.advanced),
    getSession,
    getApiKey,
    getAgentUser,
    getOAuthUser,
    bindOrigin,
    bindRequest,
  };
}
