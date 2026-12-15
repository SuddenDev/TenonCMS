import { defineMiddleware } from "astro:middleware";
import cms from "#tenon/config";
import { cachedPage } from "tenoncms/page-cache";

/**
 * Answers a page from the page cache, or renders and stores it. It runs after the host's own middleware, so that
 * runs before a stored page is served. Prerendered pages are files already. Astro adds the cookies of
 * `Astro.cookies` to the response after the middleware, so a page that sets one is found through `context.cookies`.
 */
export const onRequest = defineMiddleware((context, next) =>
  context.isPrerendered
    ? next()
    : cachedPage(cms, context.request, next, {
        setsCookie: () => !context.cookies.headers().next().done,
      }),
);
