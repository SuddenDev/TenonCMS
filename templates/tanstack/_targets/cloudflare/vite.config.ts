import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { tenonAdmin } from "tenoncms/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    // Runs the app and the CMS object in workerd, in development too.
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart(),
    viteReact(),
    // Builds the admin page that src/routes/admin.$.ts serves. The CMS object runs the jobs.
    tenonAdmin(),
  ],
});
