import { defineEventHandler, toWebRequest } from "h3";

/**
 * Passes `/_tenon`, `/sitemap.xml` and `/robots.txt` to the CMS object. Nitro's Cloudflare presets put the bindings
 * on the event, so a Node project's typecheck needs no Workers types.
 */
export default defineEventHandler((event) =>
  event.context.cloudflare.env.CMS.getByName("cms").fetch(toWebRequest(event)),
);
