import { resolve } from "node:path";
import {
  addComponent,
  addImports,
  addPlugin,
  addServerHandler,
  addTypeTemplate,
  addVitePlugin,
  createResolver,
  defineNuxtModule,
  hasNuxtModule,
  useLogger,
} from "@nuxt/kit";
import type {} from "@nuxt/nitro-server/augments";
import type { NuxtModule } from "@nuxt/schema";
import { loadEnv } from "vite";
import { API_BASE } from "../../client/index.ts";
import { clientModules } from "../admin/client-refs/client-modules.ts";
import { clientReferences } from "../admin/client-refs/client-references.ts";
import { bytesImports } from "../bytes-imports.ts";
import type { AdapterOptions } from "../admin/types.ts";
import { configResolver, readAdminPath } from "../admin/read-admin-path.ts";
import { setupAdmin } from "./lib/setup-admin.ts";
import { handlersFolder } from "./lib/handlers-folder.ts";
import { databasePackages, libsqlBinaries } from "./lib/database-packages.ts";
import { onDemandChunks } from "./lib/on-demand-chunks.ts";
import { SERVER_CMS, setupCloudflare } from "./lib/cloudflare.ts";
import { setupPageCache } from "./lib/page-cache.ts";
import { siteRoutes } from "../admin/seo-routes.ts";
import { JOBS_TASK, withJobsTask } from "../nitro-jobs.ts";

export type { AdapterOptions as Options };

/**
 * Nuxt module for tenoncms. Mounts `/_tenon`, `/sitemap.xml`, `/robots.txt` and `/llms.txt`, serves the admin page, adds
 * `useTenon()`, `useTenonSeo()`, the components `TenonLink`, `TenonBlocks`, `TenonImage`, `TenonPicture` and `TenonRichtext`, and the preview
 * runtime. It also schedules the Nitro task `tenon:jobs` every minute, unless `jobs` is `false`. Options go under
 * `tenonCms` in `nuxt.config.ts`. The admin page's path is `admin.path` of the config, read from its source at
 * startup.
 * @example
 * // nuxt.config.ts
 * modules: ['tenoncms/nuxt'],
 * tenonCms: { jobs: false }
 */
const tenonCms: NuxtModule<AdapterOptions> = defineNuxtModule<AdapterOptions>({
  meta: { name: "tenoncms", configKey: "tenonCms" },
  defaults: { entry: "./tenon.config.ts" },
  async setup(options, nuxt) {
    const resolver = createResolver(import.meta.url);
    const runtime = resolver.resolve("./runtime");
    const folder = handlersFolder(nuxt);
    const handlers = `${runtime}/${folder}`;
    if (nuxt.options.dev)
      nuxt.hook("listen", (_server, listener: { url: string }) => {
        process.env.__TENON_DEV_ORIGIN = new URL(listener.url).origin;
      });

    const configFile = resolve(nuxt.options.rootDir, options.entry!);
    const admin = await readAdminPath(
      configFile,
      configResolver,
      loadEnv(nuxt.options.dev ? "development" : "production", nuxt.options.rootDir, ""),
    );
    const { path } = admin;

    // Nuxt forwards aliases to Nitro and to the generated tsconfig paths. On Cloudflare, `setupCloudflare()` points
    // the server's CMS elsewhere.
    nuxt.options.alias["#tenon/config"] = configFile;
    nuxt.options.alias[SERVER_CMS] = configFile;
    nuxt.options.build.transpile.push(runtime);
    // A linked install would resolve its own copy of Vue from the tenoncms checkout.
    const resolveOptions = (nuxt.options.vite.resolve ??= {});
    resolveOptions.dedupe = [...(resolveOptions.dedupe ?? []), "vue", "vue-router"];
    // Nuxt transpiles tenoncms, so Vite does not pre-bundle its imports in dev. Another user of Tiptap, such as Nuxt UI,
    // gets a pre-bundled `@tiptap/core`. The renderer MUST come from the same bundle: two copies of `prosemirror-model`
    // reject each other's nodes.
    const optimizeDeps = (nuxt.options.vite.optimizeDeps ??= {});
    optimizeDeps.include = [
      ...(optimizeDeps.include ?? []),
      "tenoncms > @tiptap/core",
      "tenoncms > @tiptap/static-renderer/pm/html-string",
    ];
    addServerHandler({ route: `${API_BASE}/**`, handler: `${handlers}/handler` });

    // Nitro registers module handlers after the host's `server/routes`, so the same route here would win. The
    // host's own route, `public/` file or SEO module wins instead.
    const routes = siteRoutes(
      {
        sitemap: options.sitemap !== false && !hasNuxtModule("@nuxtjs/sitemap", nuxt),
        robots: options.robots !== false && !hasNuxtModule("@nuxtjs/robots", nuxt),
        llms: options.llms !== false && !hasNuxtModule("nuxt-llms", nuxt),
      },
      resolve(nuxt.options.rootDir, nuxt.options.dir.public),
      [resolve(nuxt.options.serverDir, "routes")],
    );
    for (const route of routes) addServerHandler({ route, handler: `${handlers}/handler` });

    // The admin page, a second client entry in the host's Vite build.
    if (path) setupAdmin(nuxt, path, runtime, folder);
    // Nitro's Rollup bundles the config, Vite the host's pages. Both MUST see the path the routes use.
    nuxt.options.vite.define = { ...nuxt.options.vite.define, ...admin.define };

    // `#tenon/client-registry`: the browser modules that `clientRef()` calls name.
    addVitePlugin(
      clientModules({ root: nuxt.options.rootDir }) as Parameters<typeof addVitePlugin>[0],
    );
    addVitePlugin(
      clientReferences(options.entry!, nuxt.options.rootDir) as Parameters<typeof addVitePlugin>[0],
    );

    // The imports of `tenon.config.ts`, which only Nitro bundles. Nuxt 5 builds Nitro with Vite, whose own handling of
    // images runs before the plugins of `nitro:config`. `addVitePlugin()` leaves that environment out.
    const configImports = [
      clientModules({ root: nuxt.options.rootDir, server: true }),
      bytesImports(),
    ];
    nuxt.options.vite.plugins = [
      ...(nuxt.options.vite.plugins ?? []),
      ...configImports.map((plugin) => ({
        ...plugin,
        applyToEnvironment: ({ name }: { name: string }) => name === "nitro",
      })),
    ];

    addImports([
      ...["useTenon", "useTenonSeo", "useLocale", "useAlternates", "useLivePreview"].map(
        (name) => ({
          name,
          from: `${runtime}/composables`,
        }),
      ),
      { name: "useBlockEdit", from: "tenoncms/vue" },
    ]);
    addComponent({ name: "TenonLink", filePath: `${runtime}/components/link` });
    for (const name of ["Blocks", "Image", "Picture", "Richtext"])
      addComponent({ name: `Tenon${name}`, export: name, filePath: "tenoncms/vue" });

    // The preview runtime reads the admin path for the bars' links; `false` renders no admin bar.
    nuxt.options.runtimeConfig.public.tenon = { admin: path };
    addPlugin(`${runtime}/plugin`);
    const { plugin, unlink } = onDemandChunks(resolver.resolve("../.."));
    addVitePlugin(plugin as Parameters<typeof addVitePlugin>[0], { server: false });
    nuxt.hook("build:manifest", unlink);
    addServerHandler({ middleware: true, handler: `${handlers}/site` });

    // Types `createClient()` from `tenoncms/client` without a type argument.
    addTypeTemplate(
      {
        filename: "types/tenoncms.d.ts",
        getContents: () => `/// <reference types="tenoncms/register" />\nexport {}\n`,
      },
      { nuxt: true, nitro: true },
    );

    nuxt.hook("nitro:config", (config) => {
      config.replace = { ...config.replace, ...admin.define };
      config.rollupConfig ??= {};
      config.rollupConfig.plugins = [
        ...(configImports as NonNullable<typeof config.rollupConfig.plugins>[number][]),
        ...(config.rollupConfig.plugins ?? []),
      ];
      config.externals ??= {};
      config.externals.traceInclude = [
        ...(config.externals.traceInclude ?? []),
        ...libsqlBinaries(),
      ];
      // The option of Nitro 3. Nitro 2 does not know it.
      const nitro3 = config as { traceDeps?: (string | RegExp)[] };
      nitro3.traceDeps = [...(nitro3.traceDeps ?? []), ...databasePackages()];

      if (options.jobs === false) return;
      config.experimental = { ...config.experimental, tasks: true };
      config.tasks = {
        ...config.tasks,
        [JOBS_TASK]: { handler: `${runtime}/server/jobs-task`, description: "Runs the due jobs" },
      };
      config.scheduledTasks = withJobsTask(config.scheduledTasks);
    });

    // The preset is known only now: Nitro reads it from the config, the environment or the CI provider.
    nuxt.hook("nitro:init", (nitro) => {
      const { preset } = nitro.options;
      setupPageCache(nitro, runtime, folder, nuxt.options.buildId);
      if (preset.startsWith("cloudflare")) setupCloudflare(nitro, runtime, folder);
      // Nitro 2 makes no Vercel Cron Job of a scheduled task, so the jobs would never run there.
      else if (folder === "server" && options.jobs !== false && preset.startsWith("vercel"))
        useLogger("tenoncms").warn(
          "Jobs do not run on Vercel: Nitro 2 has no Vercel cron. Set `tenonCms: { jobs: false }` and call the clock route: https://tenoncms.com/docs/core/operations/jobs/clock#the-clock-route",
        );
    });
  },
});

export default tenonCms;
