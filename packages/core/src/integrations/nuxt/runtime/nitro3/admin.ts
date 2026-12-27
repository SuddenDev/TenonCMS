import html from "#tenon/admin-html";
import { defineEventHandler } from "nuxt/server";

/** Serves the standalone admin page. */
export default defineEventHandler(
  () => new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }),
);
