import { defineHandler } from "nitro/h3";
import cms from "#tenon/config";
import { cmsObjectStub } from "tenoncms/cloudflare";

/**
 * Passes `/_tenon`, `/sitemap.xml`, `/robots.txt` and `/llms.txt` to the CMS object. Nitro's Cloudflare presets put the bindings
 * on the request, so a Node project's typecheck needs no Workers types.
 */
export default defineHandler(({ req }) =>
  // Nuxt wraps a request with a body in a proxy. A Durable Object takes only a real `Request`.
  cmsObjectStub(req.runtime?.cloudflare?.env.CMS, cms).fetch(new Request(req.url, req)),
);
