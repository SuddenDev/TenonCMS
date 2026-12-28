<script setup lang="ts">
import { parseDate, type DateValue } from "@internationalized/date";
import { refDebounced } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { Button } from "@/shared/components/ui/button";
import { Calendar } from "@/shared/components/ui/calendar";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/shared/components/ui/native-select";
import type { TableColumn } from "@/modules/documents/table/columns";
import { isListOp, OPS, type FilterOp, type TableFilter } from "@/modules/documents/table/filters";
import type { Choice, useChoices } from "@/modules/documents/table/composables/useChoices";

// The condition of a filter on `column`. `filter` fills the form to edit it. Yes or no and the status apply on the
// first click.
const props = defineProps<{
  column: TableColumn;
  label: string;
  choices: ReturnType<typeof useChoices>;
  filter?: TableFilter;
}>();
const emit = defineEmits<{ apply: [filter: TableFilter] }>();
const { t, locale } = useI18n();

const ops = computed(() => OPS[props.column.kind]);
const op = ref<FilterOp>(props.filter?.op ?? ops.value[0]!);
const list = computed(() => isListOp(op.value));
const editsList = !!props.filter && isListOp(props.filter.op);
const value = ref(props.filter && !editsList ? props.filter.value[0]! : "");
const picked = ref<string[]>(editsList ? [...props.filter!.value] : []);
const search = ref("");

const instant = computed(() => ["boolean", "status"].includes(props.column.kind));
const relation = computed(() => props.column.kind === "relation");
const dated = computed(() => ["date", "datetime"].includes(props.column.kind));
const input = computed(() => (props.column.kind === "number" ? "number" : "text"));
// The calendar opens at the day of the filter, else at today.
const day = computed(() => {
  try {
    return value.value ? parseDate(String(value.value)) : undefined;
  } catch {
    return undefined;
  }
});
const pick = (picked: DateValue | undefined) => picked && (value.value = picked.toString());

// A newer search wins.
const found = ref<Choice[]>([]);
const searched = refDebounced(search, 250);
let searches = 0;
watch(
  searched,
  async (q) => {
    if (!relation.value) return;
    const at = ++searches;
    const results = await props.choices.search(props.column, q);
    if (at === searches) found.value = results;
  },
  { immediate: true },
);

// Checked documents stay in the list while a search does not find them.
const options = computed(() => {
  if (!relation.value) {
    const q = search.value.trim().toLowerCase();
    return props.choices.choices(props.column).filter((o) => o.label.toLowerCase().includes(q));
  }
  const kept = picked.value
    .filter((v) => !found.value.some((o) => o.value === v))
    .map((v) => ({ value: v, label: props.choices.label(props.column, v) }));
  return [...kept, ...found.value];
});
const searchable = computed(() => relation.value || props.choices.choices(props.column).length > 8);
const text = computed(() => String(value.value).trim());
const ready = computed(() => (list.value ? picked.value.length > 0 : text.value !== ""));

const apply = (filter: Pick<TableFilter, "op" | "value">) =>
  emit("apply", { key: props.column.key, ...filter });
const submit = () =>
  ready.value && apply({ op: op.value, value: list.value ? picked.value : [text.value] });
const toggle = (v: string, on: boolean | "indeterminate") =>
  (picked.value = on === true ? [...picked.value, v] : picked.value.filter((p) => p !== v));
</script>

<template>
  <div v-if="instant" class="flex flex-col">
    <Button
      v-for="o in choices.choices(column)"
      :key="o.value"
      type="button"
      variant="ghost"
      size="sm"
      class="justify-start font-normal"
      :data-testid="`filter-option-${o.value}`"
      @click="apply({ op: 'eq', value: [o.value] })"
    >
      {{ o.label }}
    </Button>
  </div>

  <form v-else class="flex flex-col gap-2" @submit.prevent="submit">
    <NativeSelect
      v-if="ops.length > 1"
      v-model="op"
      size="sm"
      :aria-label="t('table.comparison')"
      data-testid="filter-op"
    >
      <NativeSelectOption v-for="o in ops" :key="o" :value="o">
        {{ t(`table.ops.${column.kind === "number" ? "number" : "plain"}.${o}`) }}
      </NativeSelectOption>
    </NativeSelect>

    <template v-if="list">
      <Input
        v-if="searchable"
        v-model="search"
        type="search"
        :aria-label="t('table.search')"
        :placeholder="t('table.search')"
        class="h-8"
        data-testid="filter-search"
      />
      <div class="flex max-h-56 flex-col overflow-y-auto">
        <Label
          v-for="o in options"
          :key="o.value"
          class="hover:bg-muted cursor-pointer rounded-md px-2 py-1.5 leading-5 font-normal"
        >
          <Checkbox
            :data-testid="`filter-choice-${o.value}`"
            :model-value="picked.includes(o.value)"
            @update:model-value="toggle(o.value, $event)"
          />
          <span class="truncate">{{ o.label }}</span>
        </Label>
        <p v-if="!options.length" class="text-muted-foreground px-2 py-1.5 text-sm">
          {{ t("common.noMatches") }}
        </p>
      </div>
    </template>
    <div v-else-if="dated" class="-mx-1 flex justify-center" data-testid="filter-calendar">
      <Calendar
        :model-value="day"
        :default-placeholder="day"
        :locale="locale"
        prevent-deselect
        @update:model-value="pick"
      />
    </div>
    <Input
      v-else
      v-model="value"
      :type="input"
      :aria-label="label"
      class="h-8"
      data-testid="filter-value"
      autofocus
    />

    <Button type="submit" size="sm" :disabled="!ready" data-testid="filter-apply">
      {{ t("table.apply") }}
    </Button>
  </form>
</template>
