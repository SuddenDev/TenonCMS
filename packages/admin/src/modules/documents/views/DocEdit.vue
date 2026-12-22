<script setup lang="ts">
import { CONTENT } from "@/shared/options";
import { computed, inject } from "vue";
import { useRoute, useRouter } from "vue-router";
import { tableBackKey } from "@/modules/documents/fields";
import { levelOf, levelQuery } from "@/modules/documents/nested";
import { useI18n } from "vue-i18n";
import DocPane from "@/modules/documents/components/DocPane.vue";
import { useRefs } from "@/modules/documents/composables/useRefs";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import WithTooltip from "@/shared/components/WithTooltip.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const name = route.params.name as string;
const id = route.params.id as string;
const { refs, openAt, closeAt } = useRefs();
// The way back to the list: the table with its query, else the list next to the document at the level it shows.
const back = inject(tableBackKey, undefined);
const list = computed(
  () =>
    back?.value ?? {
      path: `${CONTENT}/collections/${name}`,
      query: levelQuery(levelOf(route.query)),
    },
);
</script>

<template>
  <DocPane :name="name" :id="id" :open="openAt(-1)" @deleted="router.push(list)">
    <template #actions="{ stacked }">
      <Button
        v-if="!stacked"
        variant="ghost"
        size="icon-sm"
        :aria-label="t('common.close')"
        data-testid="doc-close"
        @click="router.push(list)"
      >
        <Icon name="x" />
      </Button>
    </template>
  </DocPane>
  <DocPane
    v-for="(r, i) in refs"
    :key="`${i}:${r.key}`"
    :name="r.collection"
    :id="r.id"
    :open="openAt(i)"
    closable
    @close="closeAt(i)"
    @deleted="closeAt(i)"
  />
</template>
