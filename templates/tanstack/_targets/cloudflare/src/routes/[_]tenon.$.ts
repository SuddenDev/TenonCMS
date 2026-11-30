import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

// The CMS API under /_tenon, served by the CMS object. The admin and the live preview call it.
// `[_]` keeps the underscore in the URL, because TanStack reads a leading `_` as a pathless route.
const handle = ({ request }: { request: Request }) => env.CMS.getByName("cms").fetch(request);

export const Route = createFileRoute("/_tenon/$")({
  server: { handlers: { ANY: handle } },
});
