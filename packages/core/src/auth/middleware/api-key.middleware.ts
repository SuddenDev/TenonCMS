import type { MiddlewareHandler } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { API_BASE, API_KEY_HEADER } from "../../client/constants.ts";
import type { Env } from "../../http/middleware/types.ts";

/**
 * Hono's CSRF check, skipped for a request with an API key: a cross-site form cannot set the header, and a
 * cross-origin `fetch` with it needs a preflight, which fails unless the host's `cors` option allows the header. A
 * key wins over the cookie, so such a request never acts as the signed-in user. Server-side callers MUST send JSON
 * or the CMS's `Origin`, as `createRequestClient()` does.
 * @returns The Hono middleware.
 * @throws {HTTPException} 403 with a message for a refused request. Hono's own check answers with none.
 */
export function csrfUnlessApiKey(): MiddlewareHandler<Env> {
  const check = csrf();
  return async (c, next) => {
    if (c.req.header(API_KEY_HEADER)) return next();
    let passed = false;
    try {
      await check(c, () => ((passed = true), next()));
    } catch (error) {
      if (passed || !(error instanceof HTTPException)) throw error;
      throw new HTTPException(403, {
        message:
          "Forbidden: a form or text write from another origin. Send JSON, or the Origin of the CMS.",
      });
    }
  };
}

const BACKUP_ROUTES = new RegExp(`^${API_BASE}/(export|import|prune)(/|$)`);

/**
 * Limits API key callers on the routes behind `session` to `/schema` with `read` on `schema`, and to the export,
 * import and prune routes with any grant on `backup`; those routes check the operation. Every other route there answers 403 to a
 * key, so a key never reaches users, invites, passwords, previews, other keys or the plugins' `routes`, whose handlers
 * expect `c.var.user`. Session callers pass.
 * @returns The Hono middleware.
 */
export function apiKeyReach(): MiddlewareHandler<Env> {
  return async (c, next) => {
    const key = c.var.apiKey;
    if (!key) return next();
    const schema = c.req.path === `${API_BASE}/schema` && key.permissions.schema?.includes("read");
    const backup = BACKUP_ROUTES.test(c.req.path) && !!key.permissions.backup?.length;
    if (!schema && !backup) return c.json({ message: "Forbidden" }, 403);
    await next();
  };
}
