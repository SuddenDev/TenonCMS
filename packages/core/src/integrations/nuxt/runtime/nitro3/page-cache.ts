import { defineMiddleware, toResponse } from "nitro/h3";
import config from "#tenon/config";
import { build } from "#tenon/page-cache";
import cms from "#tenon/server-cms";
import { cachedPage } from "tenoncms/page-cache";

/**
 * Answers a page from the page cache, or renders and stores it. It runs after the host's own middleware. Nitro 3 lets
 * a middleware wrap the renderer, so it needs no plugin like `server/page-cache-store.ts`.
 */
export default defineMiddleware((event, next) =>
  cachedPage(config, event.req, async () => toResponse(await next(), event), { api: cms, build }),
);
