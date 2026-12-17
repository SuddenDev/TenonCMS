import type { NuxtHooks } from "@nuxt/schema";

type Manifest = Parameters<NuxtHooks["build:manifest"]>[0];

/**
 * Removes the admin's entry from the client manifest, with every chunk, style and asset the site does not reach.
 * Nuxt bundles the manifest into the server, and a Worker evaluates it on every cold start.
 * The site is its entries and every chunk the admin does not reach. Nuxt unlinks some chunks from the entry, e.g.
 * pages, so the entries alone would miss them.
 * @param admin Manifest key of the admin's entry.
 */
export function removeAdminChunks(manifest: Manifest, admin: string) {
  const adminKeys = reachable(manifest, [admin]);
  const siteRoots = Object.keys(manifest).filter(
    (key) => !adminKeys.has(key) || (manifest[key]!.isEntry && key !== admin),
  );
  const siteKeys = reachable(manifest, siteRoots);

  for (const key of adminKeys) if (!siteKeys.has(key)) delete manifest[key];
}

/** The keys of `roots` and of everything they load. Styles and assets have manifest entries of their own. */
function reachable(manifest: Manifest, roots: string[]): Set<string> {
  const keys = new Set(roots);
  // A `Set` also iterates over the keys added in the loop.
  for (const key of keys) {
    const { imports = [], dynamicImports = [], css = [], assets = [] } = manifest[key] ?? {};
    for (const next of [...imports, ...dynamicImports, ...css, ...assets]) keys.add(next);
  }
  return keys;
}
