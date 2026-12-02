<script setup lang="ts">
import { computed, defineAsyncComponent } from "vue";
import type { IconName } from "../../../../core/src/admin/icons";

const props = defineProps<{ name: IconName }>();

// The admin bar imports this component, so the list of every icon MUST load only when an icon shows.
const icon = computed(() => {
  const name = props.name;
  return defineAsyncComponent(() => import("./load-icon").then((m) => m.loadIcon(name)));
});
</script>

<template>
  <component :is="icon" class="size-[1.2em]! shrink-0 leading-tight text-current" />
</template>
