import { defineMiddleware, toResponse } from "nitro/h3";
import cms from "#tenon/config";
import { build } from "#tenon/page-cache";
import { cmsObjectStub } from "tenoncms/cloudflare";
import { cachedPage } from "tenoncms/page-cache";

/** `page-cache.ts` of a Cloudflare build: the CMS object answers the content version. */
export default defineMiddleware((event, next) =>
  cachedPage(cms, event.req, async () => toResponse(await next(), event), {
    api: cmsObjectStub(event.req.runtime?.cloudflare?.env.CMS, cms),
    build,
    waitUntil: (promise) => event.waitUntil(promise),
  }),
);
