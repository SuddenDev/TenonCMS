import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { cmsObjectStub } from "tenoncms/cloudflare";
import cms from "../../tenon.config";

// The OAuth discovery documents of the CMS, served by the CMS object. An AI agent reads them before it signs in.
// `[.]` keeps the dot in the URL.
export const Route = createFileRoute("/.well-known/$")({
  server: { handlers: { GET: ({ request }) => cmsObjectStub(env.CMS, cms).fetch(request) } },
});
