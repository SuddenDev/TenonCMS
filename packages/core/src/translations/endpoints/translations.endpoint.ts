import { Hono } from "hono";
import type { Env } from "../../http/middleware/types.ts";
import type { Core } from "../../cms/runtime/types.ts";
import { notFound } from "../../http/errors.ts";

/** `GET /translations`, behind `session`: the code defaults and the stored texts. 404 without texts in the config. */
export function translationsEndpoint(core: Core) {
  return new Hono<Env>().get("/translations", async (c) => {
    if (!core.translations) throw notFound();
    return c.json(await c.var.cms.getStoredTranslations());
  });
}
