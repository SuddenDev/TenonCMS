import type { Unsubscribe, PreviewOptions } from "../config/types.ts";
import { hasSessionHint } from "./session-hint.ts";

let stop: Unsubscribe | undefined;

/**
 * Whether the page runs in the admin's live preview: its iframe or a preview tab it opened.
 * @param headers The request's headers during SSR. Only the iframe shows in them (`Sec-Fetch-Dest: iframe` with the
 * session hint cookie), so a preview tab is `false` until the browser checks `window.name`.
 */
export function isLivePreview(headers?: Headers): boolean {
  if (headers)
    return (
      headers.get("sec-fetch-dest") === "iframe" && hasSessionHint(headers.get("cookie") ?? "")
    );
  return globalThis.window?.name.startsWith("tenon-preview") ?? false;
}

/**
 * Starts the preview runtime. The mode comes from `window.name`:
 * - `tenon-preview` (the admin's iframe): live preview.
 * - `tenon-preview-…` (a preview the admin opened in a tab): live preview and the admin bar with an edit switch.
 * - Anything else: the admin bar, but only with the session hint cookie and a session. Otherwise it does nothing.
 *
 * The live preview and the admin bar load on demand. Visitors download neither, so this module and what it imports
 * MUST NOT import them statically.
 * Calling it again returns the same stop function.
 */
export const preview: (options?: PreviewOptions) => Unsubscribe = ({
  morph = false,
  admin = "/admin",
} = {}) => {
  if (stop) return stop;
  const name = globalThis.window?.name;
  if (name === undefined) return () => {};

  // The admin's own page MAY load this too (Astro injects it into every page).
  if (admin && isAdminPage(admin)) {
    if (name.startsWith("tenon-preview-")) window.name = "";
    return () => {};
  }
  if (name.startsWith("tenon-preview")) {
    return track(lazy(() => import("./live.ts").then((m) => m.startLive(name, morph, admin))));
  }
  if (!admin || !hasSessionHint()) return () => {};
  return track(
    lazy(() => import("./admin-bar.ts").then((m) => m.startAdminBar("site", admin).stop)),
  );
};

// Whether the page is the admin or below it. An admin on another origin never matches.
const isAdminPage = (admin: string) => {
  const url = new URL(admin, location.href);
  return url.origin === location.origin && (location.pathname + "/").startsWith(`${url.pathname}/`);
};

// Keeps the running stop function, so a second `preview()` returns it.
const track = (cleanup: Unsubscribe) =>
  (stop = () => {
    stop = undefined;
    cleanup();
  });

// Runs `start` once its chunk has loaded. A stop before that stops it right after.
const lazy = (start: () => Promise<Unsubscribe>): Unsubscribe => {
  let stopped = false;
  let cleanup: Unsubscribe | undefined;
  void start().then((fn) => (stopped ? fn() : (cleanup = fn)));
  return () => {
    stopped = true;
    cleanup?.();
  };
};
