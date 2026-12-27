import { useHead } from "@unhead/vue";
import { computed, h, inject, onUnmounted } from "vue";
import { useRoute, type Router, type RouteRecordRaw } from "vue-router";
import type { PageDescriptor } from "@core/admin/index.d.ts";
import Mount from "@/shared/components/Mount.vue";
import { useExtensionData } from "@/shared/composables/useExtensionData";
import { text } from "@/shared/i18n";
import { pageDataKey, pagePath } from "@/shared/options";

function hostPage({ mount, title, load }: PageDescriptor, key: string) {
  const name = `admin-page:${key}`;
  return {
    setup() {
      useHead({ title: () => text(title) ?? key });
      const route = useRoute();
      // A computed keeps the context object between renders of the router view, so `Mount` sees no change.
      if (!load) {
        const ctx = computed(() => ({ params: route.params, query: route.query }));
        return () => h(Mount, { mount, ctx: ctx.value });
      }

      // Only this route asks: while the view leaves, `route` already belongs to the next one.
      const data = useExtensionData(() =>
        route.name === name
          ? { kind: "page" as const, key, params: { ...route.params }, query: { ...route.query } }
          : undefined,
      );
      // The page header reads the same data.
      const shared = inject(pageDataKey, undefined);
      if (shared) {
        shared.value = data;
        onUnmounted(() => {
          if (shared.value === data) shared.value = undefined;
        });
      }
      // Params and query come from the request that produced the data, so they change together with it.
      const ctx = computed(() => {
        const { params, query } = data.result.value?.request ?? route;
        return { params, query };
      });
      return () => h(Mount, { mount, ctx: ctx.value, loader: data });
    },
  };
}

function pageRoute(key: string, page: PageDescriptor): RouteRecordRaw {
  return {
    name: `admin-page:${key}`,
    path: pagePath(key, page),
    component: hostPage(page, key),
    meta: {
      breadcrumb: () => text(page.title) ?? key,
      full: page.nav?.display === "main" || page.nav?.display === "none",
      pageHeader: page.pageHeader,
      page: key,
      load: page.load,
    },
  };
}

export async function addAdminPages(router: Router, pages: Record<string, PageDescriptor> = {}) {
  for (const [key, page] of Object.entries(pages)) {
    const path = pagePath(key, page);
    for (const route of router.getRoutes())
      if (route.path === path && route.name) router.removeRoute(route.name);
    router.addRoute(pageRoute(key, page));
  }
  if (Object.keys(pages).length) {
    await router.isReady();
    const route = router.currentRoute.value;
    await router.replace(route.redirectedFrom?.fullPath ?? route.fullPath);
  }
}
