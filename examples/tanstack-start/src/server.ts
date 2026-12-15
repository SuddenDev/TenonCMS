import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { cachedPage } from "tenoncms/page-cache";
import cms from "../tenon.config";

// Answers a page from the page cache when `cache` is set in tenon.config.ts. Without it, this only renders.
export default createServerEntry({
  fetch: (request, opts) => cachedPage(cms, request, () => handler.fetch(request, opts)),
});
