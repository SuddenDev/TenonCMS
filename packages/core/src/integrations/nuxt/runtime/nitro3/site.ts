import cms from "#tenon/config";
import { defineEventHandler } from "nuxt/server";

/** `server/site.ts` for Nitro 3. */
export default defineEventHandler((event) => {
  event.context.tenonSiteUrl = cms.site.url;
  event.context.tenonLocalization = cms.localization ?? null;
});
