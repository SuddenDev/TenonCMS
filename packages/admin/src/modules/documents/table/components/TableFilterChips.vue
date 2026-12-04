<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import type { TableColumn } from "@/modules/documents/table/columns";
import type { TableFilter } from "@/modules/documents/table/filters";
import TableFilterForm from "./TableFilterForm.vue";
import type { useChoices } from "@/modules/documents/table/composables/useChoices";

// A click on a chip opens its condition to edit it.
const props = defineProps<{
  filters: TableFilter[];
  columns: TableColumn[];
  label: (column: TableColumn) => string;
  choices: ReturnType<typeof useChoices>;
}>();
const emit = defineEmits<{
  remove: [filter: TableFilter];
  change: [from: TableFilter, to: TableFilter];
}>();
const { t, locale } = useI18n();

// The chip whose form is open, as `key-op`.
const editing = ref<string>();
const idOf = (filter: TableFilter) => `${filter.key}-${filter.op}`;

const day = (value: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(value),
  );

// e.g. `Pickup day after Dec 1, 2026`
function chip(filter: TableFilter) {
  const column = props.columns.find((c) => c.key === filter.key);
  if (!column) return undefined;

  const group = column.kind === "number" ? "number" : "plain";
  const values = filter.value.map((v) => {
    if (column.kind === "date" || column.kind === "datetime") return day(v);
    if (["boolean", "status", "select", "relation"].includes(column.kind))
      return props.choices.label(column, v);
    return v;
  });
  const op = t(`table.ops.${group}.${filter.op}`);
  return { label: `${props.label(column)} ${op} ${values.join(", ")}`, column };
}

function change(from: TableFilter, to: TableFilter) {
  editing.value = undefined;
  emit("change", from, to);
}
</script>

<template>
  <template v-for="filter in filters" :key="idOf(filter)">
    <span
      v-if="chip(filter)"
      :data-testid="`chip-${idOf(filter)}`"
      class="border-border bg-muted/40 inline-flex h-6 max-w-72 items-center gap-0.5 rounded-md border pr-0.5 text-xs"
    >
      <Popover
        :open="editing === idOf(filter)"
        @update:open="(o) => (editing = o ? idOf(filter) : undefined)"
      >
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            class="h-full min-w-0 justify-start rounded-r-none px-2 text-xs font-normal"
            :aria-label="t('table.editFilter', { filter: chip(filter)!.label })"
            :data-testid="`chip-edit-${idOf(filter)}`"
          >
            <span class="truncate">{{ chip(filter)!.label }}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" class="w-64 gap-2 p-2">
          <span class="text-sm font-medium">{{ label(chip(filter)!.column) }}</span>
          <TableFilterForm
            :column="chip(filter)!.column"
            :label="label(chip(filter)!.column)"
            :choices="choices"
            :filter="filter"
            @apply="(to) => change(filter, to)"
          />
        </PopoverContent>
      </Popover>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        class="size-5"
        :aria-label="t('table.removeFilter', { filter: chip(filter)!.label })"
        :data-testid="`chip-remove-${idOf(filter)}`"
        @click="emit('remove', filter)"
      >
        <Icon name="x" />
      </Button>
    </span>
  </template>
</template>
