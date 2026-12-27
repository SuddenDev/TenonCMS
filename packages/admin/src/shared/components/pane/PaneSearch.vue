<script lang="ts">
import type { HTMLAttributes } from "vue";
import { Input } from "../ui/input";

export interface PaneSearchProps {
  placeholder?: string;
  class?: HTMLAttributes["class"];
}
</script>
<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { cn } from "@/shared/utils";
import { Button } from "../ui/button";

// A search input that stays at the top of the pane while the list scrolls. The default slot holds controls at its end.
// It sticks only within its parent, so the parent MUST wrap the list as well. The pane's own content box is one screen
// tall and does not grow with the list.
const props = defineProps<PaneSearchProps>();
const { t } = useI18n();
const query = defineModel<string>({ default: "" });
</script>

<template>
  <div
    data-slot="pane-search"
    :class="
      cn(
        'border-border bg-background sticky top-0 z-10 flex h-11 items-center gap-2 border-b pr-2.5 pl-3',
        props.class,
      )
    "
  >
    <Icon name="search" class="text-muted-foreground text-sm" />
    <Input
      v-model="query"
      type="text"
      :placeholder="placeholder ?? t('pane.search')"
      :aria-label="placeholder ?? t('pane.search')"
      class="h-8 flex-1 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
      @keydown.esc="query = ''"
    />
    <Button
      v-if="query"
      type="button"
      variant="ghost"
      size="icon-xs"
      class="text-muted-foreground hover:text-foreground shrink-0"
      :aria-label="t('pane.clearSearch')"
      @click="query = ''"
    >
      <Icon name="x" class="text-xs" />
    </Button>
    <slot />
  </div>
</template>
