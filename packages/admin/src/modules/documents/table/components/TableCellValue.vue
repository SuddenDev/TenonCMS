<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import MediaThumb from "@/modules/media/components/MediaThumb.vue";
import Icon from "@/shared/components/Icon.vue";
import {
  asList,
  populatedFiles,
  relatedTitle,
  selectLabels,
} from "@/modules/documents/table/cells";
import type { TableColumn } from "@/modules/documents/table/columns";

// A cell of a document row. `status` and the title link are the table's own.
const props = defineProps<{ column: TableColumn; value: unknown }>();
const { locale } = useI18n();
const { timeZone } = useTimeZone();

const day = computed(
  () => new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeZone: "UTC" }),
);
const time = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timeZone.value,
    }),
);
const short = computed(
  () => new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeZone: timeZone.value }),
);
const when = (iso: string, format: Intl.DateTimeFormat) =>
  Number.isNaN(Date.parse(iso)) ? iso : format.format(new Date(iso));

const text = computed(() => {
  const { kind, field } = props.column;
  const value = props.value;
  if (value == null || value === "") return "";
  if (kind === "date") return when(String(value), day.value);
  if (kind === "datetime") return when(String(value), field ? time.value : short.value);
  if (kind === "select") return selectLabels(props.column, value).join(", ");
  if (field?.type === "relation") {
    const target = field.collection;
    return asList(value)
      .map((d) => relatedTitle(target, d))
      .join(", ");
  }
  if (kind === "link")
    return String(
      (value as Record<string, unknown>).title ?? (value as Record<string, unknown>).href ?? "",
    );
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
});
const title = computed(() =>
  props.column.kind === "datetime" && props.value
    ? when(String(props.value), time.value)
    : undefined,
);
const files = computed(() => populatedFiles(props.value));
</script>

<template>
  <span
    v-if="column.kind === 'boolean'"
    :class="value ? 'text-foreground' : 'text-muted-foreground/60'"
  >
    <Icon :name="value ? 'check' : 'minus'" />
    <span class="sr-only">{{ value ? "true" : "false" }}</span>
  </span>
  <span v-else-if="column.kind === 'media'" class="inline-flex items-center gap-1 align-middle">
    <MediaThumb
      v-for="file in files.slice(0, 3)"
      :key="file.id"
      :doc="file as never"
      sizes="24px"
      class="size-6 [&_svg]:text-xs"
    />
    <span v-if="files.length > 3" class="text-muted-foreground text-xs"
      >+{{ files.length - 3 }}</span
    >
  </span>
  <span v-else :title="title" :class="column.kind === 'number' && 'tabular-nums'">{{ text }}</span>
</template>
