import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { AUTHORIZATION_SERVER_PATH, PROTECTED_RESOURCE_PATH } from "../../auth/oauth-binding.ts";

const ROUTES = { sitemap: "/sitemap.xml", robots: "/robots.txt", llms: "/llms.txt" } as const;

/**
 * The site routes an adapter mounts: `/sitemap.xml`, `/robots.txt` and `/llms.txt`, unless its option is `false` or the host
 * serves the path itself, from a file in `publicDir` or a route file in one of `routeDirs` (`sitemap.xml.ts`,
 * `sitemap.xml.get.ts`, a `sitemap.xml/` folder). A route the host adds later needs a dev server restart.
 * The two OAuth discovery documents always come last. They hold `API_BASE`, so no host file serves them, and
 * the CMS answers 404 without OAuth.
 */
export function siteRoutes(
  options: { sitemap?: boolean; robots?: boolean; llms?: boolean },
  publicDir: string,
  routeDirs: string[],
) {
  const files = routeDirs.flatMap((dir) => (existsSync(dir) ? readdirSync(dir) : []));
  const owned = (name: string) =>
    existsSync(join(publicDir, name)) || files.some((f) => f === name || f.startsWith(`${name}.`));

  const seo = (Object.keys(ROUTES) as (keyof typeof ROUTES)[])
    .filter((key) => options[key] !== false)
    .map((key) => ROUTES[key])
    .filter((route) => !owned(route.slice(1)));
  return [...seo, PROTECTED_RESOURCE_PATH, AUTHORIZATION_SERVER_PATH];
}
