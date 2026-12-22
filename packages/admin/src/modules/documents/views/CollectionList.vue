<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import { computed, provide } from "vue";
import { useRoute } from "vue-router";
import { schema } from "@/shared/api";
import { CONTENT } from "@/shared/options";
import { tableBackKey } from "@/modules/documents/fields";
import CollectionDocument from "./CollectionDocument.vue";
import CollectionPaneList from "./CollectionPaneList.vue";
import CollectionTable from "./CollectionTable.vue";

// A collection with `view: "table"` shows its table. A small screen keeps the pane list, which fits next to nothing
// but works with one pane at a time.
const route = useRoute();
const name = route.params.name as string;
const wide = useMediaQuery("(width >= 40rem)");
const table = computed(() => schema.value.collections?.[name]?.view === "table" && wide.value);

// Without `ref` and `parent`, which belong to the open document.
provide(
  tableBackKey,
  computed(() => {
    if (!table.value) return undefined;
    const { ref: _, parent: __, ...query } = route.query;
    return { path: `${CONTENT}/collections/${name}`, query };
  }),
);
</script>

<template>
  <CollectionPaneList v-if="!table" />
  <CollectionTable v-else-if="!route.params.id" :name="name" />
  <CollectionDocument v-else />
</template>
