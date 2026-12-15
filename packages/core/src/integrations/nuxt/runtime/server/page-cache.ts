import { defineEventHandler, getRequestURL } from "h3";
import config from "#tenon/config";
import { build } from "#tenon/page-cache";
import cms from "#tenon/server-cms";
import { lookupPage } from "tenoncms/page-cache";

/**
 * Serves a rendered page from the page cache. On a miss it puts the key on the event, and `page-cache-store.ts`
 * stores the page under it once it rendered. It runs after the host's own middleware.
 */
export default defineEventHandler(async (event) => {
  if (event.method !== "GET") return;

  const request = new Request(getRequestURL(event), { headers: event.headers });
  const page = await lookupPage(request, config, cms, { build });
  if (page.response) return page.response;
  event.context.tenonPageKey = page.key;
});
