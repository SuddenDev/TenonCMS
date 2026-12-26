<script setup lang="ts">
import type { Drag } from "@/shared/composables/usePointerDrag";

// The line at the new place of a dragged row, and a label at the pointer: the row's title and where it goes.
defineProps<{ drag?: Drag<unknown>; title?: string; place?: string }>();
</script>

<template>
  <Teleport to="body">
    <div
      v-if="drag?.line"
      class="bg-info pointer-events-none fixed z-50 h-0.5 -translate-y-1/2 rounded-full"
      :style="{
        left: `${drag.line.left}px`,
        top: `${drag.line.top}px`,
        width: `${drag.line.width}px`,
      }"
      data-testid="drop-line"
    >
      <span class="bg-info absolute start-0 top-1/2 size-2 -translate-y-1/2 rounded-full" />
    </div>
    <div
      v-if="drag"
      class="bg-popover text-popover-foreground border-border pointer-events-none fixed z-50 max-w-64 truncate rounded-md border px-2 py-1 text-xs shadow-md"
      :style="{ left: `${drag.x + 14}px`, top: `${drag.y + 14}px` }"
      data-testid="drag-label"
    >
      {{ title }}
      <span v-if="place" class="text-muted-foreground">· {{ place }}</span>
    </div>
  </Teleport>
</template>
