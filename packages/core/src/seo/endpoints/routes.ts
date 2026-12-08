import { Hono } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import { sitemapXml } from "../../helpers/sitemap-xml.ts";
import { llmsText } from "../llms.ts";
import { robotsText } from "../robots.ts";
import { sitemapEntries } from "../sitemap-entries.ts";

/**
 * `GET /sitemap.xml`, `GET /robots.txt` and `GET /llms.txt` at the site root, outside `API_BASE`. An option set to
 * `false` mounts no route. Relative URLs resolve against `site.url`, else the request's origin.
 */
export function seoRoutes(core: Core) {
  const app = new Hono();

  if (core.sitemap)
    app.get("/sitemap.xml", async (c) => {
      const entries = await sitemapEntries(core, new URL(c.req.url).origin);
      return c.body(sitemapXml(entries), 200, { "content-type": "application/xml; charset=utf-8" });
    });

  if (core.robots)
    app.get("/robots.txt", async (c) => c.text(await robotsText(core, new URL(c.req.url).origin)));

  if (core.llms)
    app.get("/llms.txt", async (c) => c.text(await llmsText(core, new URL(c.req.url).origin)));

  return app;
}
