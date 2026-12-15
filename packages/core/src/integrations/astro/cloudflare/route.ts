import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import cms from "#tenon/config";
import { cmsObjectStub } from "tenoncms/cloudflare";

export const prerender = false;

/** Passes `/_tenon`, `/sitemap.xml`, `/robots.txt` and `/llms.txt` to the CMS object. */
export const ALL: APIRoute = ({ request }) => cmsObjectStub(env.CMS, cms).fetch(request);
