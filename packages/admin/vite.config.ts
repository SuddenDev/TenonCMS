import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "path";

const { version } = JSON.parse(
  readFileSync(new URL("../core/package.json", import.meta.url), "utf8"),
);
// A build outside a git checkout has no commit.
let commit = "";
try {
  commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
    .toString()
    .trim();
} catch {}

// The example dev server serves the API. `pnpm dev:<example>` sets CMS_URL.
const target = process.env.CMS_URL ?? "http://localhost:4321";

export default defineConfig(({ command }) => ({
  plugins: [vue(), tailwindcss()],
  test: { css: { include: [/richtext\/style\.css/] } },
  // vue-i18n feature flags: Composition API only, no devtools in production.
  define: {
    __VUE_I18N_FULL_INSTALL__: false,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
    __TENON_VERSION__: JSON.stringify(version),
    __TENON_COMMIT__: JSON.stringify(commit),
    // The build MUST bundle Vue's production code. The admin bar runs on the host's pages, and a dev copy of Vue there
    // replaces the host's `__VUE_HMR_RUNTIME__`, so the host's components stop updating in its dev server.
    ...(command === "build" && { "process.env.NODE_ENV": JSON.stringify("production") }),
  },
  build: {
    // Vue is bundled in. Hosts plug in through `mount(el)`, so no shared runtime is needed.
    lib: {
      entry: { mount: "src/index.ts", bar: "src/admin-bar/index.ts" },
      formats: ["es"],
      fileName: (_, name) => `${name}.js`,
    },
    outDir: "../core/dist/admin",
    emptyOutDir: false,
    // Each Lucide icon file builds its component at the top level. `load-icon.ts` takes only the data, so the call
    // MUST drop out, or every icon chunk imports Vue.
    rolldownOptions: { treeshake: { manualPureFunctions: ["createLucideIcon"] } },
  },
  css: {
    postcss: {
      plugins: [
        {
          // Chrome ignores `@property` in shadow roots, so the admin bar needs the fallbacks unconditionally.
          postcssPlugin: "unwrap-properties",
          AtRule: {
            supports(rule) {
              const parent = rule.parent;
              if (
                parent?.type === "atrule" &&
                "name" in parent &&
                parent.name === "layer" &&
                parent.params === "properties"
              )
                rule.replaceWith(rule.nodes ?? []);
            },
          },
        },
      ],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // better-auth rejects requests whose origin differs from the API host.
    proxy: {
      "/_tenon": { target, changeOrigin: true, headers: { origin: target } },
    },
  },
}));
