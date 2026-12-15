import { Hono } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import { loadContentVersion } from "../../db/queries/meta/content-version.query.ts";
import type { Env } from "../../http/middleware/types.ts";

/**
 * `GET /content-version`: `{ version }`, a string that changes with every change of published content. A cache of
 * rendered pages puts it into its key, so a publish makes the old entries unreachable. Open to everyone, and it
 * looks up no caller.
 */
export const versionEndpoint = (core: Core) =>
  new Hono<Env>().get("/content-version", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({ version: await loadContentVersion(await core.db()) });
  });
