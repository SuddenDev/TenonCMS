import { defineEventHandler, toWebRequest } from "h3";
import cms from "#tenon/config";
import { cmsObjectStub } from "tenoncms/cloudflare";

/**
 * Passes `/_tenon`, `/sitemap.xml`, `/robots.txt` and `/llms.txt` to the CMS object. Nitro's Cloudflare presets put the bindings
 * on the event, so a Node project's typecheck needs no Workers types.
 */
export default defineEventHandler((event) =>
  cmsObjectStub(event.context.cloudflare.env.CMS, cms).fetch(toWebRequest(event)),
);
