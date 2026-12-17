/**
 * A Vite `define` that gives the build an id, which the page cache puts into its keys (`src/page-cache/`). It
 * reaches core only where the bundler compiles core, which is the case on Cloudflare. That is where it is needed:
 * the Cloudflare cache outlives a deploy, and a page of an older build points at files that are gone.
 */
export function buildIdDefine(): Record<string, string> {
  return { __TENON_BUILD_ID__: JSON.stringify(Date.now().toString(36)) };
}
