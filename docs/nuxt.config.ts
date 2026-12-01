export default defineNuxtConfig({
  extends: ["docus"],
  vite: {
    // Bundled, yaml's CommonJS build keeps a bare `require` that fails in the ESM server build.
    // The MDC parser then fails to load at prerender and the landing page code blocks render empty.
    ssr: { external: ["yaml"] },
  },
  site: {
    name: "Tenon CMS",
    // The sitemap needs a URL. Set NUXT_SITE_URL to the deployed origin.
    url: process.env.NUXT_SITE_URL || "http://localhost:3000",
  },
  content: {
    build: {
      markdown: {
        highlight: { langs: ["astro", "tsx", "jsx"] },
      },
    },
  },
  mdc: {
    // The landing page highlights its code samples while rendering. That needs the highlight route.
    highlight: { noApiRoute: false },
  },
  nitro: {
    // Workers Builds MUST NOT pick the Cloudflare preset. It writes a Wrangler config for a server bundle that `nuxt generate` does not keep.
    preset: "static",
  },
  fonts: {
    // Nuxt Fonts only loads the first family of a font stack.
    // Inter Tight stands in for headings until the Nimbus Sans files are in `public/fonts`.
    families: [{ name: "Inter Tight", provider: "google", global: true }],
  },
});
