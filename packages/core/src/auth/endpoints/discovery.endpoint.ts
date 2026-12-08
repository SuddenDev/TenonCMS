import { Hono } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import { AUTHORIZATION_SERVER_PATH, PROTECTED_RESOURCE_PATH } from "../oauth-binding.ts";

/**
 * The two OAuth discovery documents at the site root, outside `API_BASE`. better-auth's OAuth plugin builds both
 * from the request's path. Without OAuth it answers 404.
 */
export const discoveryEndpoint = (core: Core) =>
  new Hono().on(["GET", "HEAD"], [PROTECTED_RESOURCE_PATH, AUTHORIZATION_SERVER_PATH], async (c) =>
    (await core.auth()).handler(c.req.raw),
  );
