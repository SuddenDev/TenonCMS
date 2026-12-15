import { defineMiddleware } from "astro:middleware";
import { env, waitUntil } from "cloudflare:workers";
import cms from "#tenon/config";
import { cmsObjectStub } from "tenoncms/cloudflare";
import { cachedPage } from "tenoncms/page-cache";

/**
 * `page-cache.ts` with `@astrojs/cloudflare`: the CMS object answers the content version, and the Worker stays
 * alive until the page is stored.
 */
export const onRequest = defineMiddleware((context, next) =>
  context.isPrerendered
    ? next()
    : cachedPage(cms, context.request, next, {
        api: cmsObjectStub(env.CMS, cms),
        waitUntil,
        setsCookie: () => !context.cookies.headers().next().done,
      }),
);
