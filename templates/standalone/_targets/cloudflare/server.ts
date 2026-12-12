import html from "#tenon/admin-html";
import { env } from "cloudflare:workers";
import { cmsObjectStub, tenonObject } from "tenoncms/cloudflare";
import cms from "./tenon.config";

// wrangler.jsonc binds the CMS object as `CMS`.
export const CmsObject = tenonObject(cms);

// `tenonAdmin()` fails with `admin: false`, so the config has an admin path.
const admin = cms.adminPath!;

// Headless: the API under /_tenon, served by the CMS object, and the admin under `admin.path`. Nothing else.
export default {
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/") return Response.redirect(new URL(admin, request.url), 302);
    if (pathname === admin || pathname.startsWith(`${admin}/`)) {
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    return cmsObjectStub(env.CMS, cms).fetch(request);
  },
} satisfies ExportedHandler<Env>;
