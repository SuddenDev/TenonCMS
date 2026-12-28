<script lang="ts">
import type { HTMLAttributes } from "vue";
import type { PaneLayout } from "./context";

export interface PaneMenuProps {
  layout?: PaneLayout;
  class?: HTMLAttributes["class"];
}
</script>
<script setup lang="ts">
import { toRef, computed } from "vue";
import { cn } from "@/shared/utils";
import { providePaneMenuContext } from "./context";

const props = withDefaults(defineProps<PaneMenuProps>(), { layout: "normal" });

providePaneMenuContext({ layout: toRef(() => props.layout) });

const sizes = {
  compact: "px-1 py-2",
  normal: "px-1 py-2 sm:px-2 sm:py-3",
  detailed: "px-1.5 py-2 sm:px-2 sm:py-3",
} as const;
const size = computed(() => sizes[props.layout]);
</script>

<template>
  <nav
    data-slot="pane-menu"
    :data-layout="layout"
    :class="cn('flex flex-col gap-1.5', size, props.class)"
  >
    <slot />
  </nav>
</template>
