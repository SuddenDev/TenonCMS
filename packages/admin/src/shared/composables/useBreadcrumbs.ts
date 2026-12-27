import { computed } from "vue";
import { type RouteLocation, useRoute, useRouter } from "vue-router";

declare module "vue-router" {
  interface RouteMeta {
    /** Label in the breadcrumbs. Routes without one are skipped. */
    breadcrumb?: string | ((route: RouteLocation) => string);
    /** The trail starts at this route, whatever lies above it. */
    root?: boolean;
  }
}

export type Crumb = { label: string; to: string };

/**
 * Crumbs for the current route, generated from the router: every parent path that resolves to a
 * route with `meta.breadcrumb`, up to `/`.
 */
export function useBreadcrumbs() {
  const route = useRoute();
  const router = useRouter();

  function trail(path: string): Crumb[] {
    const r = router.resolve(path);
    const up = path.slice(0, path.lastIndexOf("/")) || "/";
    const parents = path === "/" || r.meta.root ? [] : trail(up);
    const { breadcrumb } = r.meta;
    if (!r.matched.length || !breadcrumb) return parents;
    const label = typeof breadcrumb === "string" ? breadcrumb : breadcrumb(r);
    return [...parents, { label, to: r.path }];
  }

  return computed(() => trail(route.path));
}
