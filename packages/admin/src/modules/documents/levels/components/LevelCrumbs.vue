<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { LevelStep } from "@/modules/documents/levels/composables/useLevelChain";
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
import { Skeleton } from "@/shared/components/ui/skeleton";

// The path to a level of a nested collection, as the title of its pane on a screen that shows one pane at a time. The
// level on show is no link. One level above it shows as a crumb, more fold into a menu, so the title keeps the space next
// to the pane's buttons. A crumb opens the level of its document's nested documents, the collection the top level.
// `loading`: the path is not known yet.
const props = defineProps<{ collection: string; steps: LevelStep[]; loading?: boolean }>();
const emit = defineEmits<{ go: [parent: string | undefined] }>();
const { t } = useI18n();

type Crumb = { id?: string; title: string };
const current = computed(() => props.steps.at(-1));
const above = computed<Crumb[]>(() => [{ title: props.collection }, ...props.steps.slice(0, -1)]);
const title = (crumb: Crumb) => crumb.title || t("common.untitled");
const testid = (crumb: Crumb) => `level-crumb-${crumb.id ?? "top"}`;
</script>

<template>
  <Breadcrumb class="w-full min-w-0 pl-1" data-testid="level-crumbs">
    <BreadcrumbList class="flex-nowrap gap-1.5 text-[0.8rem] sm:gap-1.5">
      <BreadcrumbItem v-if="above.length > 1" class="shrink-0">
        <DropdownMenu>
          <DropdownMenuTrigger
            class="hover:text-foreground"
            :aria-label="t('common.more')"
            data-testid="level-crumbs-more"
          >
            <BreadcrumbEllipsis class="size-6" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem
              v-for="crumb in above"
              :key="testid(crumb)"
              :data-testid="testid(crumb)"
              @select="emit('go', crumb.id)"
            >
              {{ title(crumb) }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </BreadcrumbItem>
      <BreadcrumbItem v-else class="min-w-0">
        <BreadcrumbLink
          as="button"
          type="button"
          class="truncate"
          data-testid="level-crumb-top"
          @click="emit('go', undefined)"
        >
          {{ collection }}
        </BreadcrumbLink>
      </BreadcrumbItem>
      <template v-if="loading">
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <Skeleton class="h-3 w-24" data-testid="level-crumb-loading" />
        </BreadcrumbItem>
      </template>
      <template v-else-if="current">
        <BreadcrumbSeparator />
        <BreadcrumbItem class="min-w-0">
          <BreadcrumbPage class="truncate font-medium" data-testid="level-crumb-current">
            {{ title(current) }}
          </BreadcrumbPage>
        </BreadcrumbItem>
      </template>
    </BreadcrumbList>
  </Breadcrumb>
</template>
