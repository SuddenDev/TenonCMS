import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { tenonAdmin } from "tenoncms/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // tenonAdmin() builds the admin page that src/routes/admin.$.ts serves and runs the CMS jobs every minute.
  plugins: [tanstackStart(), nitro(), viteReact(), tenonAdmin()],
});
