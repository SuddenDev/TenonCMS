import cms from "#tenon/config";
import { defineEventHandler } from "h3";

/**
 * Puts `site.url` and `localization` of the config on each request's `event.context`, where the composables read them
 * during SSR without a call to the CMS. Without `localization` the value is `null`.
 */
export default defineEventHandler((event) => {
  event.context.tenonSiteUrl = cms.site.url;
  event.context.tenonLocalization = cms.localization ?? null;
});
