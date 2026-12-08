<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, inject, provide, ref, watchEffect } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useSession } from "@/modules/auth/composables/useSession";
import { layouts } from "@/shared/layouts";
import { useTheme } from "@/shared/composables/useTheme";
import { useBrand } from "@/shared/composables/useBrand";
import { CONTENT, optionsKey, sessionKey } from "@/shared/options";
import { Toaster } from "@/shared/components/ui/sonner";
import tenonIcon from "@/shared/components/logo/tenon-icon.svg?raw";

const { user, loading, load, signOut, expire, error } = useSession();
const route = useRoute();
const router = useRouter();

provide(sessionKey, { user, load, signOut, expire });

// A view loads on demand, so the session MAY arrive first. Until the opened path resolves, `route` names no page.
const opened = ref(false);
void router.isReady().finally(() => (opened.value = true));

// Without a session, an admin view sends the visitor to the sign-in, which sends them back after it.
watchEffect(() => {
  if (!opened.value || loading.value || error.value) return;
  if (!user.value && !route.meta.auth)
    void router.replace({
      path: "/login",
      query: route.path === CONTENT ? {} : { redirect: route.fullPath },
    });
  else if (user.value && route.meta.guest) void router.replace(back(route.query.redirect));
  else if (user.value && route.meta.admin && user.value.role !== "admin") void router.replace("/");
});

// Only a path inside the admin, never another origin.
function back(redirect: unknown) {
  return typeof redirect === "string" && /^\/(?!\/)/.test(redirect) ? redirect : "/";
}

// Applied here, so the theme also holds on screens without the sidebar, like the login.
useTheme();

// The same layout component is patched, not remounted, so it survives navigation.
const layout = computed(() => layouts[route.meta.layout ?? "default"]);

// A view with child routes stays mounted while its children change, e.g. the list next to a document.
// A query change never remounts: views and host pages follow it themselves.
const viewKey = computed(() =>
  route.matched.length > 1
    ? route.matched[0]!.path.replace(/:(\w+)/g, (_, k: string) => String(route.params[k]))
    : route.path,
);

const { name } = useBrand();
const options = inject(optionsKey, {});
const favicon = computed(() => options.favicon);
// A favicon has no theme of its own, so the default icon follows the OS color scheme.
const defaultFavicon = `data:image/svg+xml,${encodeURIComponent(
  tenonIcon.replace(
    "<path",
    "<style>svg{color:#171717}@media (prefers-color-scheme:dark){svg{color:#fafafa}}</style><path",
  ),
)}`;

useHead(() => ({
  titleTemplate: (title) => (title ? `${title} · ${name.value}` : name.value),
  link: !favicon.value
    ? [{ rel: "icon", type: "image/svg+xml", href: defaultFavicon }]
    : typeof favicon.value === "string"
      ? [{ rel: "icon", href: favicon.value }]
      : [
          { rel: "icon", href: favicon.value.light, media: "(prefers-color-scheme: light)" },
          { rel: "icon", href: favicon.value.dark, media: "(prefers-color-scheme: dark)" },
        ],
}));
</script>

<template>
  <RouterView v-if="route.meta.auth" :key="viewKey" />
  <div v-else-if="loading" />
  <p v-else-if="error" role="alert" class="p-4">{{ error }}</p>
  <div v-else-if="!user || (route.meta.admin && user.role !== 'admin')" />
  <component :is="layout" v-else>
    <RouterView :key="viewKey" />
  </component>
  <Toaster />
</template>
