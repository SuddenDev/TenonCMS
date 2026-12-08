import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

export const prerender = false;

/** Passes `/_tenon`, `/sitemap.xml`, `/robots.txt` and `/llms.txt` to the CMS object. */
export const ALL: APIRoute = ({ request }) => env.CMS.getByName("cms").fetch(request);
