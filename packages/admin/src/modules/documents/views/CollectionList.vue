<script setup lang="ts">
import { useMediaQuery, useStorage } from "@vueuse/core";
import { computed, provide } from "vue";
import { useRoute, useRouter } from "vue-router";
import { schema } from "@/shared/api";
import { CONTENT } from "@/shared/options";
import { type ChangeView, changeViewKey, tableBackKey } from "@/modules/documents/context";
import CollectionDocument from "../table/components/CollectionDocument.vue";
import CollectionPaneList from "../levels/components/CollectionPaneList.vue";
import CollectionTable from "../table/components/CollectionTable.vue";

// A collection with `view: "table"` shows its table, one with `view: "default"` the view the editor picked last in this
// browser, panes at first. A small screen keeps the pane list, which fits next to nothing but works with one pane at a
// time.
const route = useRoute();
const router = useRouter();
const name = route.params.name as string;
const wide = useMediaQuery("(width >= 40rem)");
const picked = useStorage(`tenon-collection-view:${name}`, "pane", undefined, {
  onError: () => {},
});
const option = computed(() => schema.value.collections?.[name]?.view);
const view = computed(() => (option.value === "default" ? picked.value : option.value));
const table = computed(() => view.value === "table" && wide.value);

// Without `ref` and `parent`, which belong to the open document.
const listRoute = computed(() => {
  const { ref: _, parent: __, ...query } = route.query;
  return { path: `${CONTENT}/collections/${name}`, query };
});
provide(
  tableBackKey,
  computed(() => (table.value ? listRoute.value : undefined)),
);

// The open document closes first, so the editor sees the view they picked.
const changeView: ChangeView = async (next) => {
  await router.push(listRoute.value);
  picked.value = next;
};
provide(
  changeViewKey,
  computed(() => (option.value === "default" && wide.value ? changeView : undefined)),
);
</script>

<template>
  <CollectionPaneList v-if="!table" />
  <CollectionTable v-else-if="!route.params.id" :name="name" />
  <CollectionDocument v-else />
</template>
