<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { RouteLocationRaw } from "vue-router";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

// `to`: the table the document came from, with its query. The text matches the pane title, so the collection name
// stays in place when a document opens. `parents`: the documents it sits in, from the top level down. With more than
// four crumbs, all but the direct parent fold into a menu.
const props = withDefaults(
  defineProps<{
    to: RouteLocationRaw;
    collection: string;
    title: string;
    parents?: { id: string; title: string; to: RouteLocationRaw }[];
  }>(),
  { parents: () => [] },
);
const { t } = useI18n();

const MAX_CRUMBS = 4;
const folds = computed(() => props.parents.length + 2 > MAX_CRUMBS);
const folded = computed(() => (folds.value ? props.parents.slice(0, -1) : []));
const shown = computed(() => (folds.value ? props.parents.slice(-1) : props.parents));
</script>

<template>
  <!-- In a narrow pane, the breadcrumb gives its space to the badges and buttons next to it. -->
  <Breadcrumb data-testid="doc-breadcrumb" class="min-w-0 shrink-[999] overflow-hidden">
    <BreadcrumbList class="flex-nowrap pl-1 text-[0.8rem] font-medium">
      <BreadcrumbItem class="shrink-0">
        <BreadcrumbLink as-child>
          <RouterLink :to="to" data-testid="doc-breadcrumb-back">{{ collection }}</RouterLink>
        </BreadcrumbLink>
      </BreadcrumbItem>
      <template v-if="folded.length">
        <BreadcrumbSeparator />
        <BreadcrumbItem class="shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger
              class="hover:text-foreground"
              :aria-label="t('common.more')"
              data-testid="doc-breadcrumb-more"
            >
              <BreadcrumbEllipsis class="size-6" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem v-for="parent in folded" :key="parent.id" as-child>
                <RouterLink :to="parent.to" :data-testid="`doc-breadcrumb-${parent.id}`">
                  {{ parent.title }}
                </RouterLink>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </BreadcrumbItem>
      </template>
      <template v-for="parent in shown" :key="parent.id">
        <BreadcrumbSeparator />
        <BreadcrumbItem class="min-w-0">
          <BreadcrumbLink as-child class="max-w-40 truncate">
            <RouterLink :to="parent.to" :data-testid="`doc-breadcrumb-${parent.id}`">
              {{ parent.title }}
            </RouterLink>
          </BreadcrumbLink>
        </BreadcrumbItem>
      </template>
      <BreadcrumbSeparator />
      <BreadcrumbItem class="min-w-0">
        <BreadcrumbPage class="truncate font-medium">{{ title }}</BreadcrumbPage>
      </BreadcrumbItem>
    </BreadcrumbList>
  </Breadcrumb>
</template>
