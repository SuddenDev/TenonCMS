import { defineEventHandler, getRequestURL } from "h3";
import cms from "#tenon/config";
import { build } from "#tenon/page-cache";
import { cmsObjectStub } from "tenoncms/cloudflare";
import { lookupPage } from "tenoncms/page-cache";

/** `page-cache.ts` of a Cloudflare build: the CMS object answers the content version. */
export default defineEventHandler(async (event) => {
  if (event.method !== "GET") return;

  const request = new Request(getRequestURL(event), { headers: event.headers });
  const stub = cmsObjectStub(event.context.cloudflare.env.CMS, cms);
  const page = await lookupPage(request, cms, stub, {
    build,
    waitUntil: (promise) => event.waitUntil(promise),
  });
  if (page.response) return page.response;
  event.context.tenonPageKey = page.key;
});
