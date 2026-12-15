import { defineMiddleware } from "astro:middleware";
import cms from "#tenon/config";
import { cachedPage } from "tenoncms/page-cache";

/**
 * Answers a page from the page cache, or renders and stores it. It runs after the host's own middleware, so that
 * runs before a stored page is served. Prerendered pages are files already.
 */
export const onRequest = defineMiddleware((context, next) =>
  context.isPrerendered ? next() : cachedPage(cms, context.request, next),
);
