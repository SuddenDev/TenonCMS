<script lang="ts">
import type { HTMLAttributes } from "vue";

export interface PaneMenuLabelProps {
  class?: HTMLAttributes["class"];
}
</script>
<script setup lang="ts">
import { cn } from "@/shared/utils";

const props = defineProps<PaneMenuLabelProps>();
</script>

<template>
  <h2
    data-slot="pane-menu-label"
    :class="cn('text-muted-foreground px-2 pt-3 pb-1 text-xs font-medium first:pt-2', props.class)"
  >
    <slot />
  </h2>
</template>
