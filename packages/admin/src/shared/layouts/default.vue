<script setup lang="ts">
import LinkedDeletionDialog from "@/shared/components/LinkedDeletionDialog.vue";
import ActionConfirmDialog from "@/shared/components/ActionConfirmDialog.vue";
import ContentMenu from "@/shared/components/navigation/ContentMenu.vue";
import { computed, onScopeDispose, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/shared/components/ui/sheet";

import { useBrand } from "@/shared/composables/useBrand";
import { providePanes } from "@/shared/composables/usePanes";
import { Pane } from "@/shared/components/pane";
import { usePerspective } from "@/shared/composables/usePerspective";
import { useBreadcrumbs } from "@/shared/composables/useBreadcrumbs";
import { useAppBar } from "@/shared/composables/useMenu";
import { useLocale, useLocaleFromRoute } from "@/shared/composables/useLocale";
import { localeLabel } from "@/shared/locale";
import { type Perspective } from "@/shared/api";
import NavUser from "@/shared/components/navigation/NavUser.vue";
import MenuPane from "@/shared/components/navigation/MenuPane.vue";
import PageTitle from "@/shared/components/navigation/PageTitle.vue";
import Themed from "@/shared/components/Themed.vue";
import Icon from "@/shared/components/Icon.vue";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { useAction } from "@/shared/composables/useAction";

const { t } = useI18n();
const route = useRoute();
const { name, headerLogo, icon } = useBrand();
const tools = useAppBar();
// The menu shows on small screens only, which have no room for the visual editor.
const menuTools = computed(() => tools.value.filter((t) => t.to !== "/presentation"));
const { run, isRunning } = useAction();
const { perspective, set, switching, error: perspectiveError } = usePerspective();
useLocaleFromRoute();
const { locales, defaultLocale, locale, select } = useLocale();
const perspectives = [
  { value: "drafts", label: "common.drafts" },
  { value: "published", label: "common.published" },
] as const;
const trail = useBreadcrumbs();
const pageTitle = computed(() => trail.value.at(-1)?.label ?? t("nav.page"));
const pageHeader = computed(() => {
  const value = route.meta.pageHeader;
  return (typeof value === "function" ? value() : value) ?? !route.meta.full;
});
const row = ref<HTMLElement>();
providePanes(row);
// The menu closes on every navigation, also a link to the page that is already open.
const menuOpen = ref(false);
onScopeDispose(useRouter().afterEach(() => (menuOpen.value = false)));
</script>

<template>
  <div class="bg-background flex h-svh flex-col overflow-hidden">
    <header
      class="border-border flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3 sm:gap-5"
    >
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <Sheet v-model:open="menuOpen">
          <SheetTrigger as-child>
            <Button variant="ghost" size="icon-sm" class="sm:hidden" :aria-label="t('nav.menu')">
              <Icon name="menu" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" class="gap-1 overflow-y-auto p-3">
            <SheetTitle class="px-2 py-1.5">{{ name }}</SheetTitle>
            <SheetClose v-for="t in menuTools" :key="t.action ?? t.href ?? t.to" as-child>
              <Button v-if="t.href" as-child variant="ghost" class="justify-start gap-2">
                <a :href="t.href" target="_blank" rel="noopener noreferrer">
                  <Icon :name="t.icon" />{{ t.label }}
                </a>
              </Button>
              <Button
                v-else-if="t.action"
                variant="ghost"
                class="justify-start gap-2"
                :disabled="isRunning(t.action)"
                @click="run(t.action, t.label, t.confirm)"
              >
                <Icon :name="t.icon" />{{ t.label }}
              </Button>
              <Button
                v-else
                as-child
                :variant="t.active ? 'secondary' : 'ghost'"
                class="justify-start gap-2"
              >
                <RouterLink :to="t.to"><Icon :name="t.icon" />{{ t.label }}</RouterLink>
              </Button>
            </SheetClose>
            <Separator class="my-2" />
            <ContentMenu class="p-0" />
            <Separator class="my-2" />
            <Button as-child variant="ghost" class="justify-start gap-2">
              <a href="/" rel="noopener noreferrer"><Icon name="globe" />{{ t("nav.goToSite") }}</a>
            </Button>
          </SheetContent>
        </Sheet>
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
        <template v-for="t in tools" :key="t.action ?? t.href ?? t.to">
          <Button v-if="t.href" as-child size="sm" variant="ghost" class="gap-1.5">
            <a :href="t.href" target="_blank" rel="noopener noreferrer">
              <Icon :name="t.icon" />{{ t.label }}
            </a>
          </Button>
          <Button
            v-else-if="t.action"
            size="sm"
            variant="ghost"
            class="gap-1.5"
            :disabled="isRunning(t.action)"
            @click="run(t.action, t.label, t.confirm)"
          >
            <Icon
              :name="isRunning(t.action) ? 'loader-circle' : t.icon"
              :class="isRunning(t.action) && 'animate-spin'"
            />
            {{ t.label }}
          </Button>
          <Button v-else as-child size="sm" :variant="t.active ? 'secondary' : 'ghost'">
            <RouterLink :to="t.to">{{ t.label }}</RouterLink>
          </Button>
        </template>
      </nav>
      <div class="flex shrink grow-0 items-center gap-1.5">
        <Button as-child variant="ghost" size="sm" class="gap-1.5 text-xs max-sm:hidden">
          <a href="/" rel="noopener noreferrer"
            ><Icon name="globe" class="" /><span>{{ t("nav.goToSite") }}</span></a
          >
        </Button>
        <DropdownMenu v-if="locales.length">
          <DropdownMenuTrigger as-child>
            <Button
              variant="ghost"
              size="sm"
              class="gap-1.5 text-xs sm:pr-1.5"
              :aria-label="t('nav.language')"
            >
              {{ locale?.toUpperCase() }}
              <Icon name="chevron-down" class="max-sm:hidden" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup
              :model-value="locale"
              @update:model-value="(l) => select(l as string)"
            >
              <DropdownMenuRadioItem v-for="l in locales" :key="l" :value="l">
                {{ localeLabel(l) }}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button
              variant="ghost"
              size="sm"
              class="gap-1.5 text-xs sm:pr-1.5"
              :disabled="switching"
            >
              <span
                :data-perspective="perspective"
                class="size-2 rounded-full data-[perspective=drafts]:bg-amber-500 data-[perspective=published]:bg-emerald-500"
                aria-hidden="true"
              />
              <span class="max-sm:sr-only">{{
                t(perspective === "drafts" ? "common.drafts" : "common.published")
              }}</span>
              <Icon name="chevron-down" class="max-sm:hidden" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup
              :model-value="perspective"
              @update:model-value="(p) => set(p as Perspective)"
            >
              <DropdownMenuRadioItem v-for="p in perspectives" :key="p.value" :value="p.value">
                {{ t(p.label) }}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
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
