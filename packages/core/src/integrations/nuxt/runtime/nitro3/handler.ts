import cms from "#tenon/server-cms";
import { defineEventHandler } from "nuxt/server";

/** Passes `/_tenon`, `/sitemap.xml`, `/robots.txt` and `/llms.txt` to the CMS. */
export default defineEventHandler((event) => cms.fetch(event.req));
