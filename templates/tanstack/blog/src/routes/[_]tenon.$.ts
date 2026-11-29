import { createFileRoute } from "@tanstack/react-router";
import cms from "../../tenon.config";

// The CMS API under /_tenon. The admin and the live preview call it.
// `[_]` keeps the underscore in the URL, because TanStack reads a leading `_` as a pathless route.
const handle = ({ request }: { request: Request }) => cms.fetch(request);

export const Route = createFileRoute("/_tenon/$")({
  server: { handlers: { ANY: handle } },
});
