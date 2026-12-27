<script setup lang="ts">
// The number of nested documents in a list. The words (`label`) show on hover, and a screen reader says them.
defineProps<{ count: number; label: string }>();
</script>

<template>
  <span
    class="bg-foreground/5 text-muted-foreground rounded px-1.5 py-0.5 text-xs tabular-nums"
    :title="label"
  >
    <span aria-hidden="true">{{ count }}</span>
    <span class="sr-only">{{ label }}</span>
  </span>
</template>
