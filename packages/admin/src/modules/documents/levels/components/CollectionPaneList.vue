<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, provide, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { schema } from "@/shared/api";
import { text } from "@/shared/i18n";
import { CONTENT } from "@/shared/options";
import { Pane } from "@/shared/components/pane";
import DragMarker from "@/shared/components/DragMarker.vue";
import { useStacked } from "@/shared/composables/usePanes";
import { reloadKey } from "@/modules/documents/context";
import LevelPane from "@/modules/documents/levels/components/LevelPane.vue";
import { useKeptPane } from "@/modules/documents/composables/useKeptPane";
import {
  type LevelStep,
  useLevelChain,
} from "@/modules/documents/levels/composables/useLevelChain";
import { levelDragKey, useLevelDrag } from "@/modules/documents/levels/composables/useLevelDrag";
import { useListLocale } from "@/modules/documents/composables/useListLocale";
import { useHasCustomOrder } from "@/modules/documents/composables/useReorder";
import { useScheduledByDoc } from "@/modules/documents/composables/useScheduledByDoc";
import { levelOf, levelQuery, levelRoute } from "@/modules/documents/levels/nested";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const name = route.params.name as string;
const collection = computed(() => schema.value.collections?.[name]);
useHead({ title: () => text(collection.value?.label) ?? name });

const { active, localeOptions } = useListLocale(() => collection.value);
const hasOrder = useHasCustomOrder(name, () => !!collection.value?.orderable);
const { scheduled, refresh: refreshScheduled } = useScheduledByDoc(name, () => collection.value);
refreshScheduled();

// One pane for the top level, then one per document on the path to the level in the route. The panes to the left
// collapse when the row is full, see `providePanes()`.
const {
  steps,
  loading,
  missing,
  learn,
  refresh: refreshChain,
} = useLevelChain(
  name,
  () => collection.value,
  () => levelOf(route.query),
  () => localeOptions.value,
);
const levels = computed(() => [
  { key: "top", path: [] as LevelStep[] },
  ...steps.value.map((step, i) => ({ key: step.id, path: steps.value.slice(0, i + 1) })),
]);

function open(id: string, parent: string | undefined, path?: LevelStep[]) {
  if (path) learn(path);
  return router.push({ path: `${CONTENT}/collections/${name}/${id}`, query: levelQuery(parent) });
}
function openLevel(parent: string | undefined, path?: LevelStep[]) {
  if (path) learn(path);
  return router.push(levelRoute(name, parent));
}
const add = (path: LevelStep[]) => open("new", path.at(-1)!.id, path);

// A write MAY rename or move a document on the path, change a count or move a document to another pane.
const panes = ref<InstanceType<typeof LevelPane>[]>([]);
async function reload() {
  refreshScheduled();
  await Promise.all([refreshChain(), ...panes.value.map((pane) => pane.reload())]);
}
provide(reloadKey, () => void reload());

const levelDrag = useLevelDrag({
  name,
  collection: () => collection.value!,
  locale: () => active.value,
  reload,
});
provide(levelDragKey, levelDrag);
const { drag, title: dragged } = levelDrag;
const dropLabel = computed(() => {
  const place = drag.value?.place;
  if (!place || place.to !== undefined) return undefined;
  if (!place.parent) return t("nested.top");
  return t("nested.inside", { title: place.parent.title || t("common.untitled") });
});

const pane = useKeptPane();
const stacked = useStacked();
</script>

<template>
  <template v-if="collection">
    <LevelPane
      v-for="(level, i) in levels"
      :key="level.key"
      ref="panes"
      v-model:has-order="hasOrder"
      :name="name"
      :path="level.path"
      :loading="loading"
      :missing="missing && i === levels.length - 1"
      :open-id="route.params.id as string | undefined"
      :next-id="steps[i]?.id"
      :scheduled="scheduled"
      @open="open"
      @add="add"
      @level="openLevel"
    />
    <DragMarker :drag="drag" :title="dragged" :place="dropLabel" />
    <RouterView v-slot="{ Component }">
      <component :is="Component" v-if="Component" :key="pane" />
      <!-- A pane, so the lists to the left collapse for it. It MUST NOT show on a phone, where the last pane hides the
      others. A small `min` keeps the last list open, except for a deep level in a window hardly wider than a phone. -->
      <Pane
        v-else-if="!stacked"
        :title="t('documents.selectDocument')"
        :min="192"
        grow
        :collapsible="false"
        hide-header
        data-testid="select-document"
      >
        <p
          class="text-muted-foreground flex h-full items-center justify-center p-4 text-center text-sm"
        >
          {{ t("documents.selectDocument") }}
        </p>
      </Pane>
    </RouterView>
  </template>
</template>
