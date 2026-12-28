<script setup lang="ts">
import { useRoute } from "vue-router";
import GlobalPane from "@/modules/documents/components/GlobalPane.vue";

// The page of one global. Listeners and attributes go to the pane.
const name = useRoute().params.name as string;
</script>

<template>
  <GlobalPane :name="name" />
</template>
