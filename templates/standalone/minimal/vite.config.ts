import { tenonAdmin } from "tenoncms/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // tenonAdmin() builds the admin page that server.ts serves and runs the CMS jobs every minute.
  plugins: [nitro(), tenonAdmin()],
});
