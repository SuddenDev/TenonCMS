<script lang="ts">
export type DataTableColumn = {
  key: string;
  label: string;
  /** The header sorts on click. */
  sortable?: boolean;
  /** Classes of the header and the cells, e.g. a width. */
  class?: string;
};
</script>
<script setup lang="ts" generic="Row extends Record<string, any>">
import { computed, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { useSortableRows } from "@/shared/composables/useSortableRows";
import { nextSort } from "./data-table";

// `sort`: `key` or `-key`, `undefined` for `defaultSort`. `selected`: the keys of the selected rows.
// Slots: `cell-<key>` gets the row and the value, `menu` the row. `open` fires when a row is clicked. With
// `reorderable`, a header moves by drag and drop or with Alt and an arrow key, and `reorder` gets the new order. With
// `movable`, each row it allows moves the same way: dragged anywhere, or with the keys while a control in it has the
// focus. `move` gets its old and new index.
const props = withDefaults(
  defineProps<{
    columns: DataTableColumn[];
    rows: Row[];
    rowKey?: string;
    selectable?: boolean;
    /** The name of a row for screen readers, e.g. its title. */
    rowLabel?: (row: Row) => string;
    loading?: boolean;
    clickable?: boolean;
    defaultSort?: string;
    reorderable?: boolean;
    movable?: (row: Row) => boolean;
  }>(),
  { rowKey: "id", defaultSort: "" },
);
const sort = defineModel<string | undefined>("sort");
const selected = defineModel<string[]>("selected", { default: () => [] });
const emit = defineEmits<{
  open: [row: Row];
  reorder: [keys: string[]];
  move: [from: number, to: number];
}>();
const slots = defineSlots<{
  [cell: `cell-${string}`]: (props: { row: Row; value: unknown }) => any;
  menu?: (props: { row: Row }) => any;
  empty?: () => any;
}>();
const { t } = useI18n();

const idOf = (row: Row) => String(row[props.rowKey]);
const effective = computed(() => sort.value ?? props.defaultSort);
function direction(key: string) {
  if (effective.value === key) return "ascending";
  if (effective.value === `-${key}`) return "descending";
  return "none";
}
const allSelected = computed<boolean | "indeterminate">(() => {
  const chosen = props.rows.filter((r) => selected.value.includes(idOf(r))).length;
  if (chosen === 0) return false;
  return chosen === props.rows.length ? true : "indeterminate";
});
const span = computed(
  () => props.columns.length + (props.selectable ? 1 : 0) + (slots.menu ? 1 : 0),
);

const toggleAll = () => {
  selected.value = allSelected.value === true ? [] : props.rows.map(idOf);
};
const toggle = (row: Row, on: boolean | "indeterminate") => {
  const id = idOf(row);
  selected.value = on === true ? [...selected.value, id] : selected.value.filter((s) => s !== id);
};
// The column takes the place of `target`, so it lands after a column to its right and before one to its left.
const dragged = ref<string>();
const over = ref<string>();
function move(key: string, target: number) {
  const keys = props.columns.map((c) => c.key);
  const from = keys.indexOf(key);
  if (from === target || target < 0 || target >= keys.length) return;
  keys.splice(from, 1);
  keys.splice(target, 0, key);
  emit("reorder", keys);
}
function drop(target: string) {
  const key = dragged.value;
  dragged.value = over.value = undefined;
  if (key)
    move(
      key,
      props.columns.findIndex((c) => c.key === target),
    );
}
function step(e: KeyboardEvent, key: string, index: number) {
  if (!props.reorderable || !e.altKey) return;
  const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!by) return;
  e.preventDefault();
  move(key, index + by);
}
const dropSide = (index: number) => {
  if (!dragged.value || over.value !== props.columns[index]?.key) return undefined;
  return props.columns.findIndex((c) => c.key === dragged.value) < index ? "after" : "before";
};

const body = useTemplateRef("body");
const { step: stepRow } = useSortableRows(
  () => (props.movable ? body.value : undefined),
  (from, to) => emit("move", from, to),
);

// A click on a control in the row does its own thing.
const rowClick = (e: MouseEvent, row: Row) => {
  if (props.clickable && !(e.target as HTMLElement).closest("a, button, input, [role=checkbox]"))
    emit("open", row);
};
</script>

<template>
  <Table data-testid="table" class="group/table text-[13px]" :aria-busy="loading">
    <TableHeader class="bg-background [&_tr]:border-border/60 sticky top-0 z-10">
      <TableRow class="hover:bg-transparent">
        <TableHead v-if="selectable" class="h-8 w-9 pr-0 pl-3">
          <Checkbox
            data-testid="select-all"
            :model-value="allSelected"
            :aria-label="t('table.selectAll')"
            :disabled="!rows.length"
            @update:model-value="toggleAll"
          />
        </TableHead>
        <TableHead
          v-for="(column, index) in columns"
          :key="column.key"
          :data-testid="`head-${column.key}`"
          :aria-sort="column.sortable ? direction(column.key) : undefined"
          :draggable="reorderable || undefined"
          :tabindex="reorderable && !column.sortable ? 0 : undefined"
          :aria-keyshortcuts="reorderable ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined"
          :data-dragging="dragged === column.key || undefined"
          :data-drop="dropSide(index)"
          :class="[
            'text-muted-foreground h-8 px-3 text-xs font-normal',
            reorderable &&
              'outline-none focus-visible:underline data-[dragging]:opacity-50 data-[drop=after]:shadow-[inset_-2px_0_var(--color-primary)] data-[drop=before]:shadow-[inset_2px_0_var(--color-primary)]',
            column.class,
          ]"
          @dragstart="
            reorderable &&
            ((dragged = column.key), $event.dataTransfer?.setData('text/plain', column.key))
          "
          @dragover="dragged && ($event.preventDefault(), (over = column.key))"
          @dragleave="over === column.key && (over = undefined)"
          @drop.prevent="drop(column.key)"
          @dragend="dragged = over = undefined"
          @keydown="step($event, column.key, index)"
        >
          <Button
            v-if="column.sortable"
            type="button"
            variant="ghost"
            size="xs"
            class="text-muted-foreground -ml-2 font-normal"
            :data-testid="`sort-${column.key}`"
            @click="sort = nextSort(effective, column.key, defaultSort)"
          >
            {{ column.label }}
            <Icon
              v-if="direction(column.key) !== 'none'"
              :name="direction(column.key) === 'ascending' ? 'arrow-up' : 'arrow-down'"
            />
          </Button>
          <template v-else>{{ column.label }}</template>
        </TableHead>
        <TableHead v-if="slots.menu" class="h-8 w-px px-2">
          <span class="sr-only">{{ t("table.rowActions") }}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
    <TableBody ref="body" :class="loading && rows.length > 0 && 'opacity-60'">
      <template v-if="loading && !rows.length">
        <TableRow v-for="n in 8" :key="n" class="border-border/60 hover:bg-transparent">
          <TableCell v-for="c in span" :key="c" class="h-9 px-3 py-0">
            <Skeleton class="h-3.5 w-3/4" />
          </TableCell>
        </TableRow>
      </template>
      <TableEmpty v-else-if="!rows.length" :colspan="span" class="text-muted-foreground">
        <slot name="empty" />
      </TableEmpty>
      <TableRow
        v-for="(row, index) in rows"
        :key="idOf(row)"
        :data-testid="`row-${idOf(row)}`"
        :data-state="selected.includes(idOf(row)) ? 'selected' : undefined"
        :data-drag-handle="movable?.(row) || undefined"
        :aria-keyshortcuts="movable?.(row) ? 'Alt+ArrowUp Alt+ArrowDown' : undefined"
        :class="['group/row border-border/60 h-9 last:border-b-0', clickable && 'cursor-pointer']"
        @click="rowClick($event, row)"
        @keydown="movable?.(row) && stepRow($event, index)"
      >
        <TableCell v-if="selectable" class="w-9 pr-0 pl-3">
          <Checkbox
            :data-testid="`select-${idOf(row)}`"
            :model-value="selected.includes(idOf(row))"
            :aria-label="rowLabel?.(row) ?? t('table.selectRow')"
            :class="[
              'transition-opacity data-[state=checked]:opacity-100 pointer-fine:opacity-0 pointer-fine:group-focus-within/row:opacity-100 pointer-fine:group-hover/row:opacity-100',
              selected.length > 0 && 'pointer-fine:opacity-100',
            ]"
            @update:model-value="toggle(row, $event)"
          />
        </TableCell>
        <TableCell
          v-for="(column, i) in columns"
          :key="column.key"
          :class="['h-9 max-w-80 truncate px-3 py-0', i === 0 && 'font-normal', column.class]"
        >
          <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]">
            {{ row[column.key] }}
          </slot>
        </TableCell>
        <TableCell v-if="slots.menu" class="h-9 w-px px-2 py-0 text-right">
          <div
            class="inline-flex transition-opacity has-data-[state=open]:opacity-100 pointer-fine:opacity-0 pointer-fine:group-focus-within/row:opacity-100 pointer-fine:group-hover/row:opacity-100"
          >
            <slot name="menu" :row="row" />
          </div>
        </TableCell>
      </TableRow>
    </TableBody>
  </Table>
</template>
