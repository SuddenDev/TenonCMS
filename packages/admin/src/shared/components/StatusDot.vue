<script setup lang="ts">
// A dot in the color of `tone`, with the state next to it.
// `compact`: only the dot, with the state as its accessible name.
defineProps<{
  label: string;
  tone: "success" | "warning" | "danger" | "muted";
  compact?: boolean;
}>();
</script>

<template>
  <span
    :data-tone="tone"
    class="data-[tone=muted]:text-muted-foreground data-[tone=danger]:text-destructive data-[tone=success]:text-success data-[tone=warning]:text-warning inline-flex items-center gap-1.5 text-sm before:size-2 before:rounded-full before:bg-current"
  >
    <span :class="compact ? 'sr-only' : 'text-foreground'">{{ label }}</span>
  </span>
</template>
