<script setup lang="ts">
import { useKeptPane } from "@/modules/documents/composables/useKeptPane";

// The open document of a collection that shows a table: a pane at full width, where the table was.
const pane = useKeptPane();
</script>

<template>
  <RouterView v-slot="{ Component }">
    <component :is="Component" v-if="Component" :key="pane" />
  </RouterView>
</template>
