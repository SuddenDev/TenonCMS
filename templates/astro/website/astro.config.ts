import { defineConfig, envField } from "astro/config";
import tenonCms from "tenoncms/astro";
// @tenon-imports

export default defineConfig({
  output: "server",
  // @tenon-options
  // Adds the admin at /admin, the CMS API at /_tenon and `Astro.locals.tenon`.
  integrations: [tenonCms()],
  env: {
    schema: {
      // @tenon-env
    },
  },
});
