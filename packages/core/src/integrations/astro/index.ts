import type { AstroIntegration } from "astro";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { API_BASE } from "../../client/index.ts";
import { clientModules } from "../admin/client-refs/client-modules.ts";
import { clientReferences } from "../admin/client-refs/client-references.ts";
import { bytesImports } from "../bytes-imports.ts";
import { faviconDefine } from "../admin/favicon.ts";
import type { AdapterOptions } from "../admin/types.ts";
import { configResolver, readAdminPath } from "../admin/read-admin-path.ts";
import { siteRoutes } from "../admin/seo-routes.ts";
import { buildIdDefine } from "../build-id.ts";
import { developmentAuth, developmentOrigin } from "../dev-auth.ts";

/** Options of the Astro integration. */
export type Options = AdapterOptions & {
  /**
   * Injects the preview runtime into every page. In the admin's preview it shows unsaved changes; after a save it
   * re-renders the page from the server, and prerendered pages only get the unsaved changes. A signed-in user with
   * the preview cookie gets the admin bar, unless the config sets `admin: false`.
   * `false` leaves it out. Defaults to `true`.
   */
  preview?: boolean;
};

/**
 * Astro integration for tenoncms. Injects `/_tenon`, the admin page and the preview runtime, and sets
 * `Astro.locals.tenon` to the CMS instance of the request's user. The admin page's path is `admin.path` of the
 * config, read from its source at startup.
 * With the `@astrojs/cloudflare` adapter, the CMS runs in a Durable Object bound as `CMS`: `/_tenon` goes to it, and
 * `Astro.locals.tenon` is the HTTP client over it, and an alarm of the object runs the jobs.
 * On Node (and in `astro dev`), an interval runs the due jobs every minute unless `jobs` is `false`.
 * @example
 * // astro.config.mjs
 * integrations: [tenonCms()]
 */
export default function tenonCms({
  entry = "./tenon.config.ts",
  preview = true,
  sitemap,
  robots,
  llms,
  jobs = true,
}: Options = {}): AstroIntegration {
  let entryPath: string;
  let cloudflare = false;
  let devHost: string | boolean;
  let devHttps = false;
  return {
    name: "tenoncms",
    hooks: {
      async "astro:config:setup"({
        command,
        config,
        injectRoute,
        injectScript,
        addMiddleware,
        updateConfig,
      }) {
        entryPath = fileURLToPath(new URL(entry, config.root));
        cloudflare = config.adapter?.name === "@astrojs/cloudflare";
        devHost = config.server.host;
        devHttps = !!config.vite.server?.https;
        // Serverless hosts freeze the process between requests, so an interval cannot tick there.
        const nodeAdapter = config.adapter?.name === "@astrojs/node";
        const runtime = cloudflare ? "./cloudflare/" : "./";

        injectRoute({
          pattern: `${API_BASE}/[...path]`,
          entrypoint: new URL(`${runtime}route.ts`, import.meta.url),
          prerender: false,
        });

        // The host's own `src/pages/sitemap.xml.ts` or `public/robots.txt` wins: Astro gives routes of the same
        // pattern equal priority.
        const pages = fileURLToPath(new URL("./pages/", config.srcDir));
        for (const pattern of siteRoutes(
          { sitemap, robots, llms },
          fileURLToPath(config.publicDir),
          [pages],
        ))
          injectRoute({
            pattern,
            entrypoint: new URL(`${runtime}route.ts`, import.meta.url),
            prerender: false,
          });

        const mode = command === "dev" ? "development" : "production";
        const admin = await readAdminPath(
          entryPath,
          configResolver,
          loadEnv(mode, fileURLToPath(config.root), ""),
        );
        const { path } = admin;
        if (path) {
          injectRoute({
            pattern: `${path}/[...path]`,
            entrypoint: new URL("./admin.astro", import.meta.url),
            prerender: false,
          });
        }

        if (preview) {
          const options = `{ morph: true, admin: ${JSON.stringify(path)} }`;
          injectScript("page", `import { preview } from 'tenoncms/preview'; preview(${options});`);
        }

        addMiddleware({
          entrypoint: new URL(`${runtime}middleware.ts`, import.meta.url),
          order: "pre",
        });
        // After the host's middleware, so that runs before a stored page is served.
        addMiddleware({
          entrypoint: new URL(`${runtime}page-cache.ts`, import.meta.url),
          order: "post",
        });

        updateConfig({
          vite: {
            plugins: [
              developmentAuth(devHost),
              clientModules(),
              clientReferences(entry),
              bytesImports(),
            ],
            resolve: { alias: { "#tenon/config": entryPath } },
            define: {
              ...admin.define,
              ...faviconDefine(fileURLToPath(config.publicDir)),
              __TENON_JOBS__: JSON.stringify(jobs && (command === "dev" || nodeAdapter)),
              ...buildIdDefine(),
            },
            // Linked workspace packages get bundled by default, which breaks libsql's native binding.
            // Dev does not bundle. Keeping core internal there lets Vite reload it when `dist/` changes.
            // Workers have no native bindings and MUST bundle core.
            ssr: command === "dev" || cloudflare ? {} : { external: ["tenoncms"] },
          },
        });
      },

      "astro:server:start"({ address }) {
        process.env.__TENON_DEV_ORIGIN = developmentOrigin(address, devHttps, devHost);
      },

      // Every wake of the CMS object parses the bundle again. Vite leaves server code unminified by default.
      "astro:build:setup"({ vite, target }) {
        if (cloudflare && target === "server") vite.build = { ...vite.build, minify: true };
      },

      "astro:config:done"({ injectTypes }) {
        // Astro's type injection takes a string. This is the only generated code.
        const module = JSON.stringify(entryPath.replace(/\.[cm]?[jt]s$/, ""));
        injectTypes({ filename: "types.d.ts", content: appTypes(module, cloudflare) });
        injectTypes({ filename: "config.d.ts", content: configTypes(module) });
      },
    },
  };
}

// Types `Astro.locals.tenon`, `locale`, `path` and the client's `Register`.
// `export {}` makes it a module, so `declare module` augments the client instead of replacing it.
function appTypes(module: string, cloudflare: boolean) {
  const cms = `typeof import(${module}).default`;
  const tenon = cloudflare ? `import('tenoncms/client').Client<${cms}>` : cms;
  return `declare global {
  namespace App {
    interface Locals {
      tenon: ${tenon}
      locale: import('tenoncms/client').Locale<typeof import(${module}).default> | undefined
      path: string
    }
  }
}
declare module 'tenoncms/client' {
  interface Register {
    cms: typeof import(${module}).default
  }
}
export {}
`;
}

// Types the `#tenon/config` alias and `?bytes` imports, as `tenoncms/register` does for other hosts.
// No `export {}`: the declarations MUST stay ambient.
function configTypes(module: string) {
  return `declare module '#tenon/config' {
  const cms: typeof import(${module}).default
  export default cms
}
declare module '*?bytes' {
  const bytes: Uint8Array<ArrayBuffer>
  export default bytes
}
`;
}
