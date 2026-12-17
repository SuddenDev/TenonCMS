import { defineConfig } from "tsdown";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/richtext/index.ts",
    // The package's `imports` map `#tenon/richtext-renderer` to one of them.
    "src/richtext/runtime/renderer.ts",
    "src/richtext/runtime/renderer.browser.ts",
    "src/integrations/vue/richtext.ts",
    "src/integrations/vue/index.ts",
    "src/integrations/react/richtext.ts",
    "src/integrations/react/index.ts",
    "src/integrations/components.ts",
    "src/client/index.ts",
    "src/integrations/astro/index.ts",
    "src/integrations/cloudflare/index.ts",
    "src/page-cache/index.ts",
    // Own entries, so libsql, `node:sqlite`, `pg` and PGlite load only for the database that uses them.
    "src/integrations/libsql/index.ts",
    "src/integrations/sqlite/index.ts",
    "src/integrations/postgres/index.ts",
    "src/integrations/pglite/index.ts",
    "src/integrations/nuxt/index.ts",
    "src/admin/config.ts",
    "src/admin/vue/vue.ts",
    "src/admin/react/react.ts",
    "src/preview/index.ts",
    // The package's `imports` map `#tenon/client-registry` to it.
    "src/admin/empty-registry.ts",
    "src/integrations/vue/preview.ts",
    "src/integrations/react/preview.ts",
    "src/integrations/vite/index.ts",
    "src/presets/index.ts",
    "src/email/smtp.ts",
    "src/email/cloudflare.ts",
    "src/auth/plugins.ts",
    // Own entries, so `node:fs`, `ipx`, `node:crypto` and `aws4fetch` stay out of bundles that do not use them.
    "src/media/storage/local/index.ts",
    "src/media/storage/s3/index.ts",
    "src/media/storage/r2/index.ts",
    "src/media/images/ipx.ts",
    "src/media/images/cloudflare.ts",
    "src/media/images/vercel.ts",
    "src/media/images/netlify.ts",
    "src/media/images/imgix.ts",
    "src/media/images/cloudinary.ts",
    "src/media/images/imagekit.ts",
    "src/media/images/bunny.ts",
    "src/media/images/imgproxy.ts",
    "src/media/images/thumbor.ts",
    "src/media/default.ts",
    // Cloudflare Workers resolve `local`, `ipx` and `default` here, by the `workerd` export condition.
    "src/media/workerd.ts",
    // The `tenon` bin.
    "src/cli/index.ts",
  ],
  // Core imports its default media through the package exports, so Workers builds get `workerd.ts` instead.
  // The admin bar is built by the admin package; the host's bundler splits it into its own chunk.
  external: [
    "tenoncms",
    "tenoncms/media/default",
    "tenoncms/admin/bar",
    "tenoncms/admin",
    "#tenon/client-registry",
    "#tenon/richtext-renderer",
    "cloudflare:workers",
  ],
  dts: true,
  // Runtime files ship as source. The host's Vite and Nitro compile them and resolve `#tenon/config`.
  copy: [
    { from: "src/integrations/astro/components", to: "dist/integrations/astro" },
    { from: "src/integrations/astro/route.ts", to: "dist/integrations/astro" },
    { from: "src/integrations/astro/middleware.ts", to: "dist/integrations/astro" },
    { from: "src/integrations/astro/page-cache.ts", to: "dist/integrations/astro" },
    { from: "src/integrations/astro/jobs-interval.ts", to: "dist/integrations/astro" },
    { from: "src/integrations/astro/admin.astro", to: "dist/integrations/astro" },
    { from: "src/integrations/astro/cloudflare", to: "dist/integrations/astro" },
    { from: "src/integrations/nuxt/runtime", to: "dist/integrations/nuxt" },
    { from: "src/client/register.d.ts", to: "dist/client" },
    // The admin's Vite build writes mount.js next to these.
    { from: "src/admin/index.d.ts", to: "dist/admin" },
    { from: "src/admin/mount.d.ts", to: "dist/admin" },
    { from: "src/admin/bar.d.ts", to: "dist/admin" },
    { from: "src/admin/icons.d.ts", to: "dist/admin" },
    { from: "src/admin/entry.ts", to: "dist/admin" },
    { from: "src/admin/virtual.d.ts", to: "dist/admin" },
  ],
});
