<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { LevelStep } from "@/modules/documents/composables/useLevelChain";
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

// The breadcrumbs of a level of a nested collection's list: the collection, which opens the top level, then each
// document from the top level down to the one whose nested documents the list shows. A crumb opens the level of its
// document's nested documents. The last one is the level on show, so it is no link. A long path keeps the collection
// and the last two crumbs, and folds the others into a menu. `loading`: the path is not known yet.
const props = defineProps<{ collection: string; steps: LevelStep[]; loading?: boolean }>();
const emit = defineEmits<{ go: [parent: string | undefined] }>();
const { t } = useI18n();

// More crumbs than this fold.
const MAX_SHOWN = 4;

const current = computed(() => props.steps.at(-1));
const above = computed(() => props.steps.slice(0, -1));
const folded = computed(() => (props.steps.length > MAX_SHOWN ? above.value.slice(0, -1) : []));
const shown = computed(() => above.value.slice(folded.value.length));
const title = (step: LevelStep) => step.title || t("common.untitled");
</script>

<template>
  <Breadcrumb class="border-border border-b px-3 py-2" data-testid="level-crumbs">
    <BreadcrumbList class="flex-nowrap text-xs">
      <BreadcrumbItem class="shrink-0">
        <BreadcrumbLink
          as="button"
          type="button"
          data-testid="level-crumb-top"
          @click="emit('go', undefined)"
        >
          {{ collection }}
        </BreadcrumbLink>
      </BreadcrumbItem>
      <template v-if="folded.length">
        <BreadcrumbSeparator />
        <BreadcrumbItem class="shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger
              class="hover:text-foreground"
              :aria-label="t('common.more')"
              data-testid="level-crumbs-more"
            >
              <BreadcrumbEllipsis class="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem
                v-for="step in folded"
                :key="step.id"
                :data-testid="`level-crumb-${step.id}`"
                @select="emit('go', step.id)"
              >
                {{ title(step) }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </BreadcrumbItem>
      </template>
      <template v-for="step in shown" :key="step.id">
        <BreadcrumbSeparator />
        <BreadcrumbItem class="min-w-0">
          <BreadcrumbLink
            as="button"
            type="button"
            class="truncate"
            :data-testid="`level-crumb-${step.id}`"
            @click="emit('go', step.id)"
          >
            {{ title(step) }}
          </BreadcrumbLink>
        </BreadcrumbItem>
      </template>
      <template v-if="loading">
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <Skeleton class="h-3 w-24" data-testid="level-crumb-loading" />
        </BreadcrumbItem>
      </template>
      <template v-else-if="current">
        <BreadcrumbSeparator />
        <BreadcrumbItem class="min-w-0">
          <BreadcrumbPage class="truncate" data-testid="level-crumb-current">
            {{ title(current) }}
          </BreadcrumbPage>
        </BreadcrumbItem>
      </template>
    </BreadcrumbList>
  </Breadcrumb>
</template>
