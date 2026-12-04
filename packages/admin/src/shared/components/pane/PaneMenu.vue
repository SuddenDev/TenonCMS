<script lang="ts">
import type { PrimitiveProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import type { PaneLayout } from "./context";

export interface PaneMenuProps extends PrimitiveProps {
  layout?: PaneLayout;
  class?: HTMLAttributes["class"];
}
</script>
<script setup lang="ts">
import { reactiveOmit } from "@vueuse/core";
import { Primitive, useForwardExpose, useForwardProps } from "reka-ui";
import { toRef, computed } from "vue";
import { cn } from "@/shared/utils";
import { providePaneMenuContext } from "./context";

const props = withDefaults(defineProps<PaneMenuProps>(), { as: "nav", layout: "normal" });
const forwarded = useForwardProps(reactiveOmit(props, "class", "layout"));
const { forwardRef } = useForwardExpose();

providePaneMenuContext({ layout: toRef(() => props.layout) });

const sizes = {
  compact: "px-1 py-2",
  normal: "px-1 py-2 sm:px-2 sm:py-3",
  detailed: "px-1.5 py-2 sm:px-2 sm:py-3",
} as const;
const size = computed(() => sizes[props.layout]);
</script>

<template>
  <Primitive
    :ref="forwardRef"
    v-bind="forwarded"
    data-slot="pane-menu"
    :data-layout="layout"
    :class="cn('flex flex-col gap-1.5', size, props.class)"
  >
    <slot />
  </Primitive>
</template>
