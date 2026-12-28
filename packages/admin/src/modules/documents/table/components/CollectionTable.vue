<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, inject, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { toast } from "vue-sonner";
import { can, canAll } from "@/shared/access";
import { client, schema, errorMessage } from "@/shared/api";
import { text } from "@/shared/i18n";
import { CONTENT } from "@/shared/options";
import { Pane } from "@/shared/components/pane";
import Icon from "@/shared/components/Icon.vue";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import DataTable, {
  type DataTableColumn,
  type RowMove,
} from "@/shared/components/data-table/DataTable.vue";
import { LEVEL_INDENT } from "@/shared/components/data-table/useRowDrag";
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
import { Skeleton } from "@/shared/components/ui/skeleton";
import { TableCell, TableRow } from "@/shared/components/ui/table";
import ConfirmDialog from "@/shared/components/ConfirmDialog.vue";
import NestedCount from "@/modules/documents/levels/components/NestedCount.vue";
import PublicationStatus from "@/modules/documents/components/PublicationStatus.vue";
import { useListLocale } from "@/modules/documents/composables/useListLocale";
import { useNestedLabels } from "@/modules/documents/levels/composables/useNestedLabels";
import { useHasCustomOrder, useReorder } from "@/modules/documents/composables/useReorder";
import { titleField } from "@/modules/documents/fields/fields";
import { changeViewKey } from "@/modules/documents/context";
import { canNest, levelQuery, levelWhere } from "@/modules/documents/levels/nested";
import { populateFor, relatedTitle } from "@/modules/documents/table/cells";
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
import { useTableTree } from "@/modules/documents/table/composables/useTableTree";
import { useTreeMove } from "@/modules/documents/levels/composables/useTreeMove";

type Doc = Record<string, any>;

const props = defineProps<{ name: string }>();
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { timeZone } = useTimeZone();
const choices = useChoices();
const columnLabel = useColumnLabel();

const changeView = inject(changeViewKey, undefined);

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
// A nested collection pages its top level, and a row expands to the documents in it. A search or filter lists the matches
// of every level flat, each with the title of its parent.
const nested = computed(() => collection.value.nested);
const nestedLabels = useNestedLabels(() => collection.value);
const isTree = computed(() => !!nested.value && !filtered.value);
const pageWhere = computed(() => ({
  ...query.value.where,
  ...(isTree.value && levelWhere(nested.value, undefined)),
}));
const populate = computed(() => {
  const paths = {
    ...populateFor(columns.value),
    ...(nested.value && !isTree.value && { [nested.value.parent]: true }),
  };
  return Object.keys(paths).length ? paths : false;
});
const { rows, total, loading, failure, selected, scheduled, load } = useTableRows(
  props.name,
  () => collection.value,
  () => ({
    find: {
      ...query.value,
      where: pageWhere.value,
      populate: populate.value,
      ...localeOptions.value,
    },
    count: { where: pageWhere.value, ...localeOptions.value },
    page: state.value.page,
    pageSize: pageSize.value,
  }),
  (page) => update({ page }),
  () => hasOrder.value !== undefined,
  (docs) => tree.prepare(docs),
);
const tree = useTableTree(
  props.name,
  () => collection.value,
  rows,
  () => ({ sort: query.value.sort, populate: populate.value, ...localeOptions.value }),
  () => !isTree.value,
);
const shown = tree.rows;
const expandable = (doc: Doc) => isTree.value && !!tree.counts.value[doc.id];
const hasExpandable = computed(() => shown.value.some(expandable));
const insideOf = (doc: Doc) => {
  const parent = nested.value && !isTree.value && doc[nested.value.parent];
  return parent && (relatedTitle(props.name, parent) || t("common.untitled"));
};
// The level of a row, `1` for the top level. A match of a search only knows whether it has a parent.
const depthOf = (doc: Doc) => (isTree.value ? tree.levelOf(doc) + 1 : insideOf(doc) ? 2 : 1);
// A bulk action MUST NOT reach a row nobody sees, such as one inside a collapsed row.
watch(shown, (docs) => {
  if (nested.value) selected.value = selected.value.filter((id) => docs.some((d) => d.id === id));
});
const titleOf = (doc: Doc) => String(doc[titleKey.value] || "") || t("common.untitled");

// In the custom order, first to last, each row the editor MAY update moves. In another order, a move first saves that
// order as the custom order, which needs `update` on every document, and the table then shows the custom order. In a
// nested collection, that is the order of one level, and a row also moves to another parent. There, a sort other than
// the custom order decides the place. The matches of several levels do not move.
const customOrder = computed(() => (state.value.sort ?? fallbackSort.value) === "custom");
const { canMove, moveInto } = useTreeMove(
  props.name,
  () => collection.value,
  () => load(),
);
const canOrder = (doc: Doc) =>
  customOrder.value ? can(collection.value, "update", doc) : canAll(collection.value, "update");
const movable = computed(() => {
  if (!collection.value.orderable || (nested.value && !isTree.value)) return undefined;
  return (doc: Doc) => canOrder(doc) || (isTree.value && canMove(doc));
});
function dropRule(doc: Doc, parent: Doc | undefined) {
  if (parent?.id === tree.parentOf(doc)) return canOrder(doc) ? "place" : undefined;
  if (!canMove(doc)) return undefined;
  return customOrder.value ? "place" : "parent";
}
const dropLabel = (parent: Doc | undefined) =>
  parent ? t("nested.inside", { title: titleOf(parent) }) : t("nested.top");

function move({ row, parent, after, before }: RowMove<Doc>) {
  if (parent?.id !== tree.parentOf(row)) return moveToParent({ row, parent, after, before });
  const ids = tree.siblings(row).value.map((d) => d.id);
  const others = ids.filter((id) => id !== row.id);
  const to = after ? others.indexOf(after.id) + 1 : others.indexOf(before?.id);
  return moveInLevel(row, ids.indexOf(row.id), to);
}
async function moveInLevel(doc: Doc, from: number, to: number) {
  const reorder = useReorder(props.name, tree.siblings(doc), load, hasOrder, {
    read: () => (nested.value && collection.value.localized ? localeOptions.value : undefined),
    replace: () =>
      nested.value
        ? { title: t("nested.replaceOrder"), text: t("nested.replaceOrderText") }
        : undefined,
  });
  const order = customOrder.value ? undefined : { sort: query.value.sort, ...localeOptions.value };
  if ((await reorder(from, to, order)) && order)
    update({ sort: undefined, page: state.value.page });
}
async function moveToParent({ row, parent, after, before }: RowMove<Doc>) {
  const named = (doc: Doc | undefined) => doc && { id: doc.id as string, title: titleOf(doc) };
  const from = shown.value.find((d) => d.id === tree.parentOf(row));
  const near = after ? { after: after.id } : before && { before: before.id };
  const place = customOrder.value ? near : undefined;
  const moved = await moveInto(named(row)!, named(from), named(parent), {
    place,
    locale: active.value,
  });
  if (!moved) return;
  if (parent) tree.expand(parent.id);
  await load();
}

const docTo = (id: string) => ({
  path: `${CONTENT}/collections/${props.name}/${id}`,
  query: route.query,
});
const open = (doc: Doc) => router.push(docTo(doc.id));

// The new document starts inside `doc`, which is expanded on the way back.
function addNested(doc: Doc) {
  tree.expand(doc.id);
  return router.push({ ...docTo("new"), query: { ...route.query, ...levelQuery(doc.id) } });
}

async function duplicate(doc: Doc) {
  try {
    const created = await client.duplicate(props.name, doc.id);
    await router.push(docTo(created.id));
  } catch (e) {
    toast.error(errorMessage(e));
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
      shown.value.find((d) => d.id === id),
    ),
  ),
);

const { exportCsv, status: exportStatus } = useCsvExport();
const exportOpen = ref(false);
// The page counts the top level alone, an export of all results holds every level.
const everyLevel = ref(0);
const exportTotal = computed(() => (isTree.value ? everyLevel.value : total.value));
async function openExport() {
  if (isTree.value)
    everyLevel.value = await client
      .count(props.name, { where: query.value.where, ...localeOptions.value } as never)
      .catch(() => total.value);
  exportOpen.value = true;
}
// The rows an export keeps. The page read again holds the ones of a flat table. The rows on show in a tree come from
// several levels, so the export looks for them among all documents.
function exportRows(scope: ExportChoice["scope"]) {
  const { where, sort } = query.value;
  const ids = shown.value.map((d) => d.id as string);
  const picked = scope === "selected" ? ids.filter((id) => selected.value.includes(id)) : undefined;
  if (scope === "all") return { query: { where, sort } };
  // ponytail: reads the whole collection for a few rows. Filter by id when core allows it in `where`.
  if (isTree.value) return { query: { where, sort }, ids: picked ?? ids };
  return { query: query.value, ids: picked };
}
const exportColumns = computed(() => ({
  visible: columns.value,
  all: allColumns(collection.value),
}));
// The page and the selected rows are read again, so they get the chosen columns, values and language. A new page
// clears the selection, so the selected rows are on this page.
async function download(choice: ExportChoice) {
  try {
    await exportCsv({
      name: props.name,
      collection: collection.value,
      columns: exportColumns.value[choice.fields],
      ...exportRows(choice.scope),
      locale: choice.locale,
      raw: choice.values === "raw",
      separator: choice.separator,
    });
    exportOpen.value = false;
  } catch (e) {
    toast.error(errorMessage(e));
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
            <DropdownMenuContent align="end" class="w-auto">
              <DropdownMenuItem data-testid="export-csv" @select="openExport">
                <Icon name="download" />{{ t("table.exportCsv") }}…
              </DropdownMenuItem>
              <DropdownMenuItem
                v-if="changeView"
                data-testid="switch-view"
                @select="changeView('pane')"
              >
                <Icon name="columns-3" />{{ t("documents.paneView") }}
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
          :rows="shown"
          :level="nested && tree.levelOf"
          :holds="tree.isClosed"
          :drop-rule="dropRule"
          :drop-label="dropLabel"
          :loading="loading"
          :row-label="titleOf"
          :movable="movable"
          selectable
          clickable
          reorderable
          @update:sort="(sort) => update({ sort })"
          @reorder="(keys) => (visible = keys)"
          @move="move"
          @expand="(doc) => tree.toggle(doc.id)"
          @open="open"
        >
          <template
            v-for="(column, i) in columns"
            :key="column.key"
            #[`cell-${column.key}`]="{ row, value }"
          >
            <!-- The first cell of a nested collection holds the place in the tree next to the link. -->
            <div
              v-if="i === 0"
              :class="nested ? 'flex min-w-0 items-center gap-1' : 'contents'"
              :style="nested && { paddingInlineStart: `${tree.levelOf(row) * LEVEL_INDENT}rem` }"
            >
              <Button
                v-if="expandable(row)"
                type="button"
                variant="ghost"
                size="icon-xs"
                class="text-muted-foreground aria-expanded:text-muted-foreground relative -ms-1.5 shrink-0 after:absolute after:-inset-1.5 aria-expanded:bg-transparent"
                :aria-expanded="tree.isOpen(row.id)"
                :aria-label="`${nestedLabels.view()}: ${titleOf(row)}`"
                :data-testid="`nested-toggle-${row.id}`"
                @click="tree.toggle(row.id)"
              >
                <Icon
                  :name="tree.isOpen(row.id) ? 'chevron-down' : 'chevron-right'"
                  class="cn-rtl-flip"
                />
              </Button>
              <span
                v-else-if="hasExpandable"
                class="-ms-1.5 w-6 shrink-0"
                :data-testid="`nested-space-${row.id}`"
              />
              <span v-if="tree.levelOf(row)" class="sr-only">
                {{ t("nested.level", { n: tree.levelOf(row) + 1 }) }}
              </span>
              <RouterLink
                :to="docTo(row.id)"
                :class="[
                  'focus-visible:ring-ring/50 -mx-1 rounded px-1 outline-none focus-visible:ring-2',
                  nested && 'truncate',
                ]"
                :data-testid="`open-${row.id}`"
              >
                <PublicationStatus
                  v-if="column.kind === 'status'"
                  :doc="row"
                  :scheduled="scheduled.get(row.id)"
                  compact
                  inline
                />
                <template v-else-if="column.key === titleKey">{{ titleOf(row) }}</template>
                <TableCellValue v-else :column="column" :value="value" />
              </RouterLink>
              <span v-if="insideOf(row)" class="text-muted-foreground ms-1.5 truncate text-xs">
                {{ t("nested.inside", { title: insideOf(row) }) }}
              </span>
              <NestedCount
                v-if="tree.counts.value[row.id]"
                class="ms-1 shrink-0"
                :count="tree.counts.value[row.id]!"
                :label="nestedLabels.count(tree.counts.value[row.id]!)"
                :data-testid="`nested-count-${row.id}`"
              />
            </div>
            <template v-else-if="column.kind === 'status'">
              <span v-if="!isTranslated(row)" class="text-muted-foreground text-xs">
                {{ t("common.notTranslated") }}
              </span>
              <PublicationStatus
                v-else
                :doc="row"
                :scheduled="scheduled.get(row.id)"
                compact
                inline
              />
            </template>
            <TableCellValue v-else :column="column" :value="value" />
          </template>
          <template #menu="{ row }">
            <TableRowMenu
              :row="row"
              :collection="collection"
              @open="open(row)"
              :add-nested="canNest(nested, depthOf(row)) ? nestedLabels.add() : undefined"
              @duplicate="duplicate(row)"
              @add-nested="addNested(row)"
              @remove="askDelete([row.id])"
            />
          </template>
          <template v-if="nested" #after="{ row, span }">
            <TableRow
              v-for="tail in tree.tailsAfter(row)"
              :key="tail.parent"
              class="border-border/60 hover:bg-transparent"
              :data-level="tail.level"
              data-level-end
              :data-testid="`nested-${tail.state}-row-${tail.parent}`"
            >
              <TableCell class="h-9 w-9 p-0" />
              <TableCell :colspan="span - 1" class="h-9 px-3 py-0">
                <div
                  class="flex items-center gap-2"
                  :style="{ paddingInlineStart: `${tail.level * LEVEL_INDENT + 1.375}rem` }"
                >
                  <Skeleton
                    v-if="tail.state === 'loading'"
                    role="status"
                    class="h-3.5 w-32"
                    :aria-label="t('common.loading')"
                  />
                  <span
                    v-else-if="tail.state === 'failed'"
                    class="text-destructive truncate"
                    role="alert"
                    :data-testid="`nested-failed-${tail.parent}`"
                  >
                    {{ tail.failure }}
                  </span>
                  <Button
                    v-if="tail.state === 'failed'"
                    type="button"
                    variant="outline"
                    size="xs"
                    :data-testid="`nested-retry-${tail.parent}`"
                    @click="tree.retry(tail.parent)"
                  >
                    {{ t("common.retry") }}
                  </Button>
                  <Button
                    v-else-if="tail.state === 'more'"
                    type="button"
                    variant="ghost"
                    size="xs"
                    class="text-muted-foreground -ms-2"
                    :data-testid="`nested-more-${tail.parent}`"
                    @click="tree.more(tail.parent)"
                  >
                    {{ t("nested.more") }}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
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
      :total="exportTotal"
      :page="shown.length"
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
