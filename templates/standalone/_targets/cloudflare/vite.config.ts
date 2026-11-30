import { cloudflare } from "@cloudflare/vite-plugin";
import { tenonAdmin } from "tenoncms/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // cloudflare() runs server.ts and the CMS object in workerd, in development too.
  // tenonAdmin() builds the admin page that server.ts serves. The CMS object runs the jobs.
  plugins: [cloudflare(), tenonAdmin()],
});
