import { createFileRoute } from "@tanstack/react-router";
import cms from "../../tenon.config";

// The OAuth discovery documents of the CMS. An AI agent reads them before it signs in.
// `[.]` keeps the dot in the URL.
export const Route = createFileRoute("/.well-known/$")({
  server: { handlers: { GET: ({ request }) => cms.fetch(request) } },
});
