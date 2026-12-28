<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { schema, type Field } from "@/shared/api";
import { text } from "@/shared/i18n";
import { type Doc, documentTitle } from "@/modules/documents/fields/fields";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";

// The join fields of a document: each lists the documents that link to it. They are read-only.
// `joined`: the documents by the key of their join. `failure`: why they did not load.
// `open`: the user picked a document, to show it in a pane.
defineProps<{
  joins: { key: string; field: Extract<Field, { type: "join" }> }[];
  joined: Record<string, Doc[]>;
  failure: string;
}>();
const emit = defineEmits<{ open: [collection: string, id: string] }>();
const { t } = useI18n();

const label = (collection: string, d: Doc) => {
  const c = schema.value.collections?.[collection];
  return (c && documentTitle(d, c)) || String(d.id);
};
</script>

<template>
  <section v-for="j in joins" :key="j.key" class="mt-4">
    <h2 class="text-muted-foreground mb-1 text-xs">{{ text(j.field.label) ?? j.key }}</h2>
    <ul class="divide-border border-border divide-y rounded-md border">
      <li v-for="d in joined[j.key] ?? []" :key="d.id">
        <Button
          type="button"
          variant="ghost"
          class="h-auto w-full justify-between rounded-none px-3 py-2 font-normal"
          :data-testid="`join-${j.key}-${d.id}`"
          @click="emit('open', j.field.collection, d.id)"
        >
          {{ label(j.field.collection, d) }}
          <Icon name="arrow-up-right" class="text-muted-foreground" />
        </Button>
      </li>
      <li v-if="!joined[j.key]?.length" class="text-muted-foreground px-3 py-2 text-sm">
        {{ failure || t("documents.nothingLinked") }}
      </li>
    </ul>
  </section>
</template>
