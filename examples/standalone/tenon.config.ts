import { resolve } from "node:path";
import { defineCms } from "tenoncms";
import { libsql } from "tenoncms/libsql";
import { ExamplePlugin } from "tenoncms/plugins/example";
import { ipx } from "tenoncms/media/ipx";
import { local } from "tenoncms/media/local";
import { pagesPreset } from "tenoncms/presets";
import { posts } from "./collections/posts";

export default defineCms({
  collections: { posts },
  presets: [
    // `examples/headless-site` renders posts only, so pages have no permalink and no preview button.
    pagesPreset({
      permalink: undefined,
      seo: true,
      blocks: { text: { label: "Text", fields: { body: { type: "textarea" } } } },
    }),
  ],
  media: {
    storage: local({ dir: resolve(".uploads") }),
    maxSize: 5 * 1024 ** 3,
    images: { provider: ipx() },
  },
  plugins: [ExamplePlugin()],
  database: libsql(process.env.DATABASE_URL ?? "file:./cms.db"),
  secret: process.env.TENON_SECRET!,
  mcp: true,
  site: { url: process.env.TENON_SITE_URL },
  // The CMS origin. A site on another origin MUST set it next to `site.url`, or sign-in uses the site's origin.
  auth: { baseURL: process.env.TENON_CMS_URL },
});
