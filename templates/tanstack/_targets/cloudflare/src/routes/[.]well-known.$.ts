import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

// The OAuth discovery documents of the CMS, served by the CMS object. An AI agent reads them before it signs in.
// `[.]` keeps the dot in the URL.
export const Route = createFileRoute("/.well-known/$")({
  server: { handlers: { GET: ({ request }) => env.CMS.getByName("cms").fetch(request) } },
});
