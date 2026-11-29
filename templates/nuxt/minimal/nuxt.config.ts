export default defineNuxtConfig({
  compatibilityDate: "2026-09-01",
  modules: ["tenoncms/nuxt"],
  css: ["@fontsource-variable/geist", "~/assets/site.css"],
  app: { head: { htmlAttrs: { lang: "en" } } },
  // @tenon-options
  runtimeConfig: {
    // @tenon-runtime-config
  },
});
