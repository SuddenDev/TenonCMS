import { isAnonymousRequest } from "../auth/get-caller.ts";
import { sessionCookieOf } from "../cms/create-cms.ts";

// A shared cache knows a page by its URL alone. So it MUST keep none: it would hand a page with drafts to a visitor
// and the page of a visitor to an editor. The browser of a visitor MAY keep the page, but checks it on each use.
const VISITOR = "private, no-cache";
const CALLER = "private, no-store";

/**
 * The `Cache-Control` of rendered HTML that sets none, so no shared cache picks a lifetime on its own.
 * @param headers The headers of the request.
 * @param cms The instance that `defineCms()` returns.
 */
export function htmlCacheControl(headers: Headers, cms: object): string {
  return isAnonymousRequest(headers, sessionCookieOf(cms)) ? VISITOR : CALLER;
}
