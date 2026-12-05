<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { toast } from "vue-sonner";
import { can, canAll } from "@/shared/access";
import { client, schema } from "@/shared/api";
import { text } from "@/shared/i18n";
import { CONTENT } from "@/shared/options";
import { Icon, Pane } from "@/shared";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import DataTable, { type DataTableColumn } from "@/shared/components/data-table/DataTable.vue";
import DataTablePagination from "@/shared/components/data-table/DataTablePagination.vue";
import { PAGE_SIZES } from "@/shared/components/data-table/data-table";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Input } from "@/shared/components/ui/input";
import ConfirmDialog from "@/modules/users/components/ConfirmDialog.vue";
import PublicationStatus from "@/modules/documents/components/PublicationStatus.vue";
import { useListLocale } from "@/modules/documents/composables/useListLocale";
import { useHasCustomOrder, useReorder } from "@/modules/documents/composables/useReorder";
import { titleField } from "@/modules/documents/fields";
import { populateFor } from "@/modules/documents/table/cells";
import { allColumns } from "@/modules/documents/table/columns";
import type { ExportChoice } from "@/modules/documents/table/export";
import { putFilter } from "@/modules/documents/table/filters";
import { buildQuery, defaultSort } from "@/modules/documents/table/query";
import TableBulkBar from "@/modules/documents/table/components/TableBulkBar.vue";
import TableCellValue from "@/modules/documents/table/components/TableCellValue.vue";
import TableDisplayMenu from "@/modules/documents/table/components/TableDisplayMenu.vue";
import TableExportSheet from "@/modules/documents/table/components/TableExportSheet.vue";
import TableFilterChips from "@/modules/documents/table/components/TableFilterChips.vue";
import TableFilterMenu from "@/modules/documents/table/components/TableFilterMenu.vue";
import TableRowMenu from "@/modules/documents/table/components/TableRowMenu.vue";
import { useBulkActions } from "@/modules/documents/table/composables/useBulkActions";
import { useChoices } from "@/modules/documents/table/composables/useChoices";
import { useColumnLabel } from "@/modules/documents/table/composables/useColumnLabel";
import { useCsvExport } from "@/modules/documents/table/composables/useCsvExport";
import { useTableColumns } from "@/modules/documents/table/composables/useTableColumns";
import { useTableRows } from "@/modules/documents/table/composables/useTableRows";
import { useTableState } from "@/modules/documents/table/composables/useTableState";

type Doc = Record<string, any>;

const props = defineProps<{ name: string }>();
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { timeZone } = useTimeZone();
const choices = useChoices();
const columnLabel = useColumnLabel();

const collection = computed(() => schema.value.collections![props.name]!);
const label = computed(() => text(collection.value.label) ?? props.name);
useHead({ title: () => label.value });

const { active, localeOptions, isTranslated } = useListLocale(() => collection.value);
const { available, columns, visible, changed, reset } = useTableColumns(
  props.name,
  () => collection.value,
);
const { state, update, pageSize, resize, search, filtered, clear } = useTableState(
  () => available.value,
  () => !!collection.value.orderable,
);
const hasOrder = useHasCustomOrder(props.name, () => !!collection.value.orderable);
const fallbackSort = computed(() => defaultSort(collection.value, hasOrder.value));

const titleKey = computed(() => titleField(collection.value));
const searchable = computed(
  () => available.value.find((c) => c.key === titleKey.value)?.kind === "text",
);
const tableColumns = computed<DataTableColumn[]>(() =>
  columns.value.map((c) => ({ key: c.key, label: columnLabel(c), sortable: c.sortable })),
);

const query = computed(() =>
  buildQuery(
    state.value,
    available.value,
    searchable.value ? titleKey.value : undefined,
    timeZone.value,
    pageSize.value,
    fallbackSort.value,
  ),
);
const populate = computed(() => {
  const paths = populateFor(columns.value);
  return Object.keys(paths).length ? paths : false;
});
const { rows, total, loading, failure, selected, scheduled, load } = useTableRows(
  props.name,
  () => collection.value,
  () => ({
    find: { ...query.value, populate: populate.value, ...localeOptions.value },
    count: { where: query.value.where, ...localeOptions.value },
    page: state.value.page,
    pageSize: pageSize.value,
  }),
  (page) => update({ page }),
  () => hasOrder.value !== undefined,
);
const titleOf = (doc: Doc) => String(doc[titleKey.value] || "") || t("common.untitled");

// In the custom order, first to last, each row the editor MAY update moves. In another order, a move first saves that
// order as the custom order, which needs `update` on every document, and the table then shows the custom order.
const customOrder = computed(() => (state.value.sort ?? fallbackSort.value) === "custom");
const reorder = useReorder(props.name, rows, load, hasOrder);
const movable = computed(() => {
  if (!collection.value.orderable) return undefined;
  if (customOrder.value) return (doc: Doc) => can(collection.value, "update", doc);
  return canAll(collection.value, "update") ? () => true : undefined;
});
async function move(from: number, to: number) {
  const shown = customOrder.value ? undefined : { sort: query.value.sort, ...localeOptions.value };
  if ((await reorder(from, to, shown)) && shown)
    update({ sort: undefined, page: state.value.page });
}

const docTo = (id: string) => ({
  path: `${CONTENT}/collections/${props.name}/${id}`,
  query: route.query,
});
const open = (doc: Doc) => router.push(docTo(doc.id));

async function duplicate(doc: Doc) {
  try {
    const created = await client.duplicate(props.name, doc.id);
    await router.push(docTo(created.id));
  } catch (e) {
    toast.error((e as Error).message);
  }
}

const { busy, bulk, deleting, confirming, askDelete } = useBulkActions(
  props.name,
  () => active.value,
  async () => {
    selected.value = [];
    await load();
  },
);
const canPublish = computed(
  () => collection.value.drafts !== false && can(collection.value, "update"),
);
const canDeleteAll = computed(() =>
  selected.value.every((id) =>
    can(
      collection.value,
      "delete",
      rows.value.find((d) => d.id === id),
    ),
  ),
);

const { exportCsv, status: exportStatus } = useCsvExport();
const exportOpen = ref(false);
const exportColumns = computed(() => ({
  visible: columns.value,
  all: allColumns(collection.value),
}));
// The page and the selected rows are read again, so they get the chosen columns, values and language. A new page
// clears the selection, so the selected rows are on this page.
async function download(choice: ExportChoice) {
  const { where, sort } = query.value;
  try {
    await exportCsv({
      name: props.name,
      collection: collection.value,
      columns: exportColumns.value[choice.fields],
      query: choice.scope === "all" ? { where, sort } : query.value,
      ids: choice.scope === "selected" ? selected.value : undefined,
      locale: choice.locale,
      raw: choice.values === "raw",
      separator: choice.separator,
    });
    exportOpen.value = false;
  } catch (e) {
    toast.error((e as Error).message);
  }
}
</script>

<template>
  <Pane v-if="collection" :title="label" :min="448" grow :collapsible="false">
    <template #actions>
      <Button v-if="can(collection, 'create')" as-child size="sm" class="gap-1">
        <RouterLink
          :to="{ path: `${CONTENT}/collections/${name}/new`, query: route.query }"
          data-testid="new-document"
        >
          <Icon name="plus" />{{ t("documents.new") }}
        </RouterLink>
      </Button>
    </template>

    <div class="relative flex h-full min-h-0 flex-col">
      <div
        class="border-border flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-1 border-b px-3 py-1.5"
      >
        <div v-if="searchable" class="relative">
          <Icon
            name="search"
            class="text-muted-foreground pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-sm"
          />
          <Input
            v-model="search"
            type="search"
            data-testid="search"
            :aria-label="t('table.search')"
            :placeholder="t('table.search')"
            class="h-7 w-44 pl-7 text-sm md:text-[13px]"
          />
        </div>
        <TableFilterMenu
          :columns="available"
          :label="columnLabel"
          :choices="choices"
          @add="(f) => update({ filters: putFilter(state.filters, f) })"
        />
        <TableFilterChips
          :filters="state.filters"
          :columns="available"
          :label="columnLabel"
          :choices="choices"
          @remove="(f) => update({ filters: state.filters.filter((x) => x !== f) })"
          @change="(from, to) => update({ filters: putFilter(state.filters, to, from) })"
        />
        <div class="ml-auto flex items-center gap-1.5">
          <TableDisplayMenu
            v-model:visible="visible"
            :sort="state.sort"
            :default-sort="fallbackSort"
            :custom-order="collection.orderable"
            :columns="available"
            :label="columnLabel"
            :changed="changed"
            @update:sort="(sort) => update({ sort })"
            @reset="reset"
          />
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                data-testid="table-options"
                :aria-label="t('table.options')"
              >
                <Icon name="ellipsis" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem data-testid="export-csv" @select="exportOpen = true">
                <Icon name="download" />{{ t("table.exportCsv") }}…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p v-if="failure" class="text-destructive px-3 py-2 text-sm" role="alert">{{ failure }}</p>

      <!-- The table's own container scrolls sideways, so the sticky header would stick to it. This area scrolls both
      ways instead. -->
      <div class="min-h-0 flex-1 overflow-auto [&>[data-slot=table-container]]:overflow-visible">
        <DataTable
          v-model:selected="selected"
          :sort="state.sort"
          :default-sort="fallbackSort"
          :columns="tableColumns"
          :rows="rows"
          :loading="loading"
          :row-label="titleOf"
          :movable="movable"
          selectable
          clickable
          reorderable
          @update:sort="(sort) => update({ sort })"
          @reorder="(keys) => (visible = keys)"
          @move="move"
          @open="open"
        >
          <template
            v-for="(column, i) in columns"
            :key="column.key"
            #[`cell-${column.key}`]="{ row, value }"
          >
            <RouterLink
              v-if="i === 0"
              :to="docTo(row.id)"
              class="focus-visible:ring-ring/50 -mx-1 rounded px-1 outline-none focus-visible:ring-2"
              :data-testid="`open-${row.id}`"
            >
              <PublicationStatus
                v-if="column.kind === 'status'"
                :doc="row"
                :scheduled="scheduled.get(row.id)"
                compact
              />
              <template v-else-if="column.key === titleKey">{{ titleOf(row) }}</template>
              <TableCellValue v-else :column="column" :value="value" />
            </RouterLink>
            <template v-else-if="column.kind === 'status'">
              <span v-if="!isTranslated(row)" class="text-muted-foreground text-xs">
                {{ t("common.notTranslated") }}
              </span>
              <PublicationStatus v-else :doc="row" :scheduled="scheduled.get(row.id)" compact />
            </template>
            <TableCellValue v-else :column="column" :value="value" />
          </template>
          <template #menu="{ row }">
            <TableRowMenu
              :row="row"
              :collection="collection"
              @open="open(row)"
              @duplicate="duplicate(row)"
              @remove="askDelete([row.id])"
            />
          </template>
          <template #empty>
            <div class="flex flex-col items-center gap-2" data-testid="table-empty">
              <Icon name="inbox" class="text-xl" />
              {{ t(filtered ? "common.noMatches" : "common.nothingYet") }}
              <Button
                v-if="filtered"
                type="button"
                variant="ghost"
                size="sm"
                data-testid="clear-filters"
                @click="clear"
              >
                {{ t("table.clearFilters") }}
              </Button>
            </div>
          </template>
        </DataTable>
      </div>

      <DataTablePagination
        :page="state.page"
        :page-size="pageSize"
        :sizes="PAGE_SIZES"
        :total="total"
        @update:page="(page) => update({ page })"
        @update:page-size="resize"
      />

      <div
        v-if="selected.length"
        class="pointer-events-none absolute inset-x-0 bottom-14 z-20 flex justify-center px-3"
      >
        <TableBulkBar
          class="pointer-events-auto"
          :count="selected.length"
          :busy="busy"
          :publish="canPublish"
          :remove="canDeleteAll"
          @publish="bulk('publish', selected)"
          @unpublish="bulk('unpublish', selected)"
          @remove="askDelete(selected)"
          @clear="selected = []"
        />
      </div>
    </div>

    <TableExportSheet
      v-model:open="exportOpen"
      :total="total"
      :page="rows.length"
      :selected="selected.length"
      :columns="{ visible: exportColumns.visible.length, all: exportColumns.all.length }"
      :locale="active"
      :status="exportStatus"
      @export="download"
    />
    <ConfirmDialog
      v-model:open="confirming"
      :title="t('table.deleteTitle', { count: deleting.length }, deleting.length)"
      :text="t('table.deleteText')"
      :action="t('common.delete')"
      destructive
      @confirm="bulk('delete', deleting)"
    />
  </Pane>
</template>
