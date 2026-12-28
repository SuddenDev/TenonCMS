<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import LinkedDeletionDialog from "@/shared/components/LinkedDeletionDialog.vue";
import ActionConfirmDialog from "@/shared/components/ActionConfirmDialog.vue";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { useBrand } from "@/shared/composables/useBrand";
import { providePanes } from "@/shared/composables/usePanes";
import { Pane } from "@/shared/components/pane";
import { usePerspective } from "@/shared/composables/usePerspective";
import { useBreadcrumbs } from "@/shared/composables/useBreadcrumbs";
import { useAppBar } from "@/shell/composables/useMenu";
import { useLocaleFromRoute } from "@/shared/composables/useLocale";
import LanguageMenu from "@/shell/components/LanguageMenu.vue";
import MobileMenu from "@/shell/components/MobileMenu.vue";
import NavUser from "@/shell/components/NavUser.vue";
import MenuPane from "@/shell/components/MenuPane.vue";
import PageTitle from "@/shell/components/PageTitle.vue";
import PerspectiveMenu from "@/shell/components/PerspectiveMenu.vue";
import Themed from "@/shared/components/Themed.vue";
import Icon from "@/shared/components/Icon.vue";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { useAction } from "@/shared/composables/useAction";

const { t } = useI18n();
const route = useRoute();
const { name, headerLogo, icon } = useBrand();
const tools = useAppBar();
const { run, isRunning } = useAction();
const { error: perspectiveError } = usePerspective();
useLocaleFromRoute();
const trail = useBreadcrumbs();
const pageTitle = computed(() => trail.value.at(-1)?.label ?? t("nav.page"));
const pageHeader = computed(() => {
  const value = route.meta.pageHeader;
  return (typeof value === "function" ? value() : value) ?? !route.meta.full;
});
const row = ref<HTMLElement>();
providePanes(row);
</script>

<template>
  <div class="bg-background flex h-svh flex-col overflow-hidden">
    <header
      class="border-border flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3 sm:gap-5"
    >
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <MobileMenu :tools="tools" />
        <RouterLink to="/" class="flex min-w-0 items-center gap-2">
          <Themed
            v-if="headerLogo"
            :src="headerLogo"
            :alt="name"
            class="h-7 max-w-40 object-contain"
          />
          <template v-else>
            <Themed :src="icon" class="size-7 object-contain" />
            <span class="min-w-16 truncate text-sm font-medium">{{ name }}</span>
          </template>
        </RouterLink>
      </div>
      <nav class="flex flex-1 items-center gap-1 max-sm:hidden">
        <template v-for="tool in tools" :key="tool.action ?? tool.href ?? tool.to">
          <Button v-if="tool.href" as-child size="sm" variant="ghost" class="gap-1.5">
            <a :href="tool.href" target="_blank" rel="noopener noreferrer">
              <Icon :name="tool.icon" />{{ tool.label }}
            </a>
          </Button>
          <Button
            v-else-if="tool.action"
            size="sm"
            variant="ghost"
            class="gap-1.5"
            :disabled="isRunning(tool.action)"
            @click="run(tool.action, tool.label, tool.confirm)"
          >
            <Icon
              :name="isRunning(tool.action) ? 'loader-circle' : tool.icon"
              :class="isRunning(tool.action) && 'animate-spin'"
            />
            {{ tool.label }}
          </Button>
          <Button v-else as-child size="sm" :variant="tool.active ? 'secondary' : 'ghost'">
            <RouterLink :to="tool.to">{{ tool.label }}</RouterLink>
          </Button>
        </template>
      </nav>
      <div class="flex shrink grow-0 items-center gap-1.5">
        <Button as-child variant="ghost" size="sm" class="gap-1.5 text-xs max-sm:hidden">
          <a href="/" rel="noopener noreferrer"
            ><Icon name="globe" class="" /><span>{{ t("nav.goToSite") }}</span></a
          >
        </Button>
        <LanguageMenu />
        <PerspectiveMenu />
        <Separator orientation="vertical" class="mr-1.5 h-6 self-center!" />
        <NavUser />
      </div>
    </header>
    <p
      v-if="perspectiveError"
      class="text-destructive border-border border-b px-3 py-2 text-sm"
      role="alert"
    >
      {{ perspectiveError }}
    </p>
    <LinkedDeletionDialog />
    <ActionConfirmDialog />
    <TooltipProvider :delay-duration="300">
      <div ref="row" class="flex min-h-0 flex-1 overflow-x-auto">
        <div v-if="route.meta.full" class="flex min-w-0 flex-1 flex-col">
          <header
            v-if="pageHeader"
            class="border-border flex h-12 shrink-0 items-center border-b px-4"
          >
            <PageTitle :value="pageHeader" />
          </header>
          <main class="min-h-0 flex-1 overflow-auto"><slot /></main>
        </div>
        <template v-else>
          <MenuPane v-if="route.meta.menu !== false" />
          <slot v-if="route.meta.panes" />
          <Pane
            v-else
            :title="typeof pageHeader === 'string' ? pageHeader : pageTitle"
            :hide-header="pageHeader === false"
            :min="448"
            grow
            :collapsible="false"
          >
            <template v-if="typeof pageHeader === 'object'" #header>
              <header class="border-border flex h-12 shrink-0 items-center border-b px-4">
                <PageTitle :value="pageHeader" />
              </header>
            </template>
            <main class="h-full"><slot /></main>
          </Pane>
        </template>
      </div>
    </TooltipProvider>
  </div>
</template>
