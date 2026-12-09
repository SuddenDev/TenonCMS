export default defineNuxtConfig({
  extends: ["docus"],
  vite: {
    // Bundled, yaml's CommonJS build keeps a bare `require` that fails in the ESM server build.
    // The MDC parser then fails to load at prerender and the landing page code blocks render empty.
    ssr: { external: ["yaml"] },
  },
  app: {
    head: {
      // Feed readers find the blog feed from every page.
      link: [
        {
          rel: "alternate",
          type: "application/rss+xml",
          title: "Tenon CMS blog",
          href: "/blog/rss.xml",
        },
      ],
    },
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
    highlight: {
      noApiRoute: false,
      theme: { light: "github-light-default" },
    },
  },
  nitro: {
    // Workers Builds MUST NOT pick the Cloudflare preset. It writes a Wrangler config for a server bundle that `nuxt generate` does not keep.
    preset: "static",
    // No page links to the feed with an `<a>`, so the crawler does not find it.
    prerender: { routes: ["/blog/rss.xml"] },
  },
  ogImage: {
    // nuxt-og-image defaults to 1200x600. 1200x630 is the size link previews expect.
    defaults: { width: 1200, height: 630 },
  },
  sitemap: {
    // Docus lists the `docs` collection. This source adds the blog.
    sources: ["/api/__sitemap__/blog"],
  },
  fonts: {
    // Nuxt Fonts only loads the first family of a font stack.
    // Inter Tight stands in for headings until the Nimbus Sans files are in `public/fonts`.
    families: [{ name: "Inter Tight", provider: "google", global: true }],
  },
});
