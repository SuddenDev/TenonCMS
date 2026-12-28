<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { RouteLocationRaw } from "vue-router";
import type { Collection } from "@core/schema";
import Icon from "@/shared/components/Icon.vue";
import { LEVEL_INDENT } from "@/shared/components/data-table/useRowDrag";
import { Button } from "@/shared/components/ui/button";
import NestedCount from "@/modules/documents/levels/components/NestedCount.vue";
import { useNestedLabels } from "@/modules/documents/levels/composables/useNestedLabels";

// The first cell of a row: the link to the document and, in a nested collection, its place in the tree. The slot
// holds the content of the link.
// `expanded`: `undefined` for a row that does not expand. `spacer`: another row expands, so this one keeps the room
// of the button. `inside`: the title of the parent, for a match of a search.
const props = withDefaults(
  defineProps<{
    collection: Collection;
    id: string;
    title: string;
    to: RouteLocationRaw;
    level: number;
    count?: number;
    expanded?: boolean;
    spacer?: boolean;
    inside?: string;
  }>(),
  { expanded: undefined },
);
const emit = defineEmits<{ toggle: [] }>();
const { t } = useI18n();

const nested = computed(() => props.collection.nested);
const nestedLabels = useNestedLabels(() => props.collection);
</script>

<template>
  <div
    :class="nested ? 'flex min-w-0 items-center gap-1' : 'contents'"
    :style="nested && { paddingInlineStart: `${level * LEVEL_INDENT}rem` }"
  >
    <Button
      v-if="expanded !== undefined"
      type="button"
      variant="ghost"
      size="icon-xs"
      class="text-muted-foreground aria-expanded:text-muted-foreground relative -ms-1.5 shrink-0 after:absolute after:-inset-1.5 aria-expanded:bg-transparent"
      :aria-expanded="expanded"
      :aria-label="`${nestedLabels.view()}: ${title}`"
      :data-testid="`nested-toggle-${id}`"
      @click="emit('toggle')"
    >
      <Icon :name="expanded ? 'chevron-down' : 'chevron-right'" class="cn-rtl-flip" />
    </Button>
    <span v-else-if="spacer" class="-ms-1.5 w-6 shrink-0" :data-testid="`nested-space-${id}`" />
    <span v-if="level" class="sr-only">
      {{ t("nested.level", { n: level + 1 }) }}
    </span>
    <RouterLink
      :to="to"
      :class="[
        'focus-visible:ring-ring/50 -mx-1 rounded px-1 outline-none focus-visible:ring-2',
        nested && 'truncate',
      ]"
      :data-testid="`open-${id}`"
    >
      <slot />
    </RouterLink>
    <span v-if="inside" class="text-muted-foreground ms-1.5 truncate text-xs">
      {{ t("nested.inside", { title: inside }) }}
    </span>
    <NestedCount
      v-if="count"
      class="ms-1 shrink-0"
      :count="count"
      :label="nestedLabels.count(count)"
      :data-testid="`nested-count-${id}`"
    />
  </div>
</template>
