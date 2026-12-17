import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (path: string) => fileURLToPath(new URL(`src/${path}`, import.meta.url));

// Core imports its own `tenoncms/media/default` so hosts can swap it by export condition. Tests use the source.
// `tenoncms/admin/bar` is built by the admin package. Tests mock it, so the alias only has to resolve.
// Vite rejects a `#` import that the package's `imports` do not list, so `#app` and `#tenon/config` need an alias even
// when mocked.
const alias = (mediaDefault: string) => ({
  "#app": "nuxt/app",
  "#tenon/config": src("admin/empty-registry.ts"),
  "#tenon/client-registry": src("admin/empty-registry.ts"),
  "#tenon/richtext-renderer": src("richtext/runtime/renderer.ts"),
  "tenoncms/media/default": src(mediaDefault),
  "tenoncms/admin/bar": src("admin/bar.d.ts"),
  "tenoncms/admin": src("admin/config.ts"),
});

// `*.workerd.test.ts` runs in workerd, inside the Worker of `src/tests/workerd/`. The `pglite` and `sqlite` projects
// run the integration suite and the database tests again on PGlite and `node:sqlite`. `pnpm test` runs only `node`,
// `pnpm test:full` runs every project, one after another (`groupOrder`): PGlite alone peaks near 9 GB with three workers,
// and all four at once ran out of memory on GitHub's 16 GB runners.
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: alias("media/default.ts") },
        test: {
          name: "node",
          exclude: ["**/node_modules/**", "**/*.workerd.test.ts"],
          env: { BETTER_AUTH_URL: "http://localhost" },
          sequence: { groupOrder: 0 },
        },
      },
      {
        resolve: { alias: alias("media/default.ts") },
        test: {
          name: "pglite",
          include: ["src/tests/*.test.ts", "src/db/{migrations,queries}/**/*.test.ts"],
          exclude: ["**/*.workerd.test.ts"],
          env: { CMS_TEST_DB: "pglite", BETTER_AUTH_URL: "http://localhost" },
          sequence: { groupOrder: 1 },
          // ponytail: each test clones a migrated PGlite (`setup.ts`), about 0.1 s per instance. Reset one database
          // per file instead if the suite gets too slow.
          testTimeout: 20_000,
          hookTimeout: 30_000,
        },
      },
      {
        resolve: { alias: alias("media/default.ts") },
        test: {
          name: "sqlite",
          include: ["src/tests/*.test.ts", "src/db/{migrations,queries}/**/*.test.ts"],
          exclude: ["**/*.workerd.test.ts"],
          env: { CMS_TEST_DB: "sqlite", BETTER_AUTH_URL: "http://localhost" },
          sequence: { groupOrder: 2 },
        },
      },
      {
        resolve: { alias: alias("media/workerd.ts") },
        plugins: [
          cloudflareTest({ wrangler: { configPath: "./src/tests/workerd/wrangler.jsonc" } }),
        ],
        test: {
          name: "workerd",
          include: ["src/**/*.workerd.test.ts"],
          sequence: { groupOrder: 3 },
        },
      },
    ],
  },
});
