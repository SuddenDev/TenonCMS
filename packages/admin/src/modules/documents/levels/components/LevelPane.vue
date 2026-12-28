<script setup lang="ts">
import { useElementVisibility, useStorage, watchDebounced } from "@vueuse/core";
import { computed, inject, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import { can, canAll } from "@/shared/access";
import { client, schema, errorMessage } from "@/shared/api";
import { text } from "@/shared/i18n";
import { CONTENT } from "@/shared/options";
import { ago } from "@/shared/utils";
import {
  Pane,
  PaneMenu,
  PaneMenuItem,
  PaneMenuOptions,
  PaneMenuSkeleton,
  PaneSearch,
  type PaneLayout,
  type PaneSort,
} from "@/shared/components/pane";
import { useStacked } from "@/shared/composables/usePanes";
import Icon from "@/shared/components/Icon.vue";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import MediaThumb from "@/modules/media/components/MediaThumb.vue";
import PublicationStatus from "@/modules/documents/components/PublicationStatus.vue";
import { useListLocale } from "@/modules/documents/composables/useListLocale";
import { useReorder } from "@/modules/documents/composables/useReorder";
import { useNestedCounts } from "@/modules/documents/levels/composables/useNestedCounts";
import { useNestedLabels } from "@/modules/documents/levels/composables/useNestedLabels";
import type { LevelStep } from "@/modules/documents/levels/composables/useLevelChain";
import { type DragLevel, levelDragKey } from "@/modules/documents/levels/composables/useLevelDrag";
import { canNest, levelQuery, levelWhere, parentIdOf } from "@/modules/documents/levels/nested";
import LevelCrumbs from "@/modules/documents/levels/components/LevelCrumbs.vue";
import LevelScope from "@/modules/documents/levels/components/LevelScope.vue";
import NestedCount from "@/modules/documents/levels/components/NestedCount.vue";
import { titleField } from "@/modules/documents/fields/fields";
import { changeViewKey } from "@/modules/documents/context";
import { populatedFiles, populateFor } from "@/modules/documents/table/cells";
import type { Job } from "@core/jobs/types";
import type { TableColumn } from "@/modules/documents/table/columns";
import { buildWhere } from "@/modules/documents/table/query";
import { putFilter, type TableFilter } from "@/modules/documents/table/filters";
import TableCellValue from "@/modules/documents/table/components/TableCellValue.vue";
import TableFilterChips from "@/modules/documents/table/components/TableFilterChips.vue";
import TableFilterMenu from "@/modules/documents/table/components/TableFilterMenu.vue";
import { useChoices } from "@/modules/documents/table/composables/useChoices";
import { useColumnLabel } from "@/modules/documents/table/composables/useColumnLabel";
import { useTableColumns } from "@/modules/documents/table/composables/useTableColumns";

type Doc = Record<string, any>;

// The list of a collection in one pane. A nested collection gets a pane per open level, each with its own search,
// filters and sort. `path`: the documents from the top level down to this level, empty for the top level and for a
// collection that is not nested. `loading`: the path is not known yet. `missing`: the level's document cannot be read.
// `openId`: the open document. `nextId`: the document whose level the next pane shows.
const props = defineProps<{
  name: string;
  path: LevelStep[];
  loading?: boolean;
  missing?: boolean;
  openId?: string;
  nextId?: string;
  scheduled: Map<string, Job[]>;
}>();
// Whether the collection has a custom order, `undefined` while unknown. The panes share it, because the first move in one
// of them gives every level its order.
const hasOrder = defineModel<boolean | undefined>("hasOrder", { default: undefined });
// `open` and `add` name the level the panes then end on. `path` leads to it, when this pane knows it.
const emit = defineEmits<{
  open: [id: string, parent: string | undefined, path?: LevelStep[]];
  add: [path: LevelStep[]];
  level: [parent: string | undefined, path?: LevelStep[]];
}>();

const { t, locale: adminLocale } = useI18n();
const name = props.name;
// The views check that the collection exists.
const collection = computed(() => schema.value.collections![name]!);
const { timeZone } = useTimeZone();
const choices = useChoices();
const columnLabel = useColumnLabel();
const { localeOptions, isTranslated } = useListLocale(() => collection.value);
const titleKey = computed(() => titleField(collection.value));
const thumbnailKey = computed(() => collection.value.thumbnailField);

const docs = ref<Doc[]>([]);
const loading = ref(true);
const search = ref("");
const searched = ref("");
watchDebounced(search, (value) => (searched.value = value), { debounce: 300 });
const filters = ref<TableFilter[]>([]);
// The custom order once the collection has one, else the last edited first. `picked` is the editor's choice.
const defaultSort = computed(() =>
  collection.value.orderable && hasOrder.value ? "custom" : "updatedAt",
);
const picked = ref<string>();

// A search or filter covers this level. In the first pane it MAY cover every level: its rows then show where they sit,
// and the panes next to it show the opened result in its place.
const nested = computed(() => collection.value.nested);
const parent = computed(() => props.path.at(-1)?.id);
const searching = computed(() => !!searched.value.trim() || filters.value.length > 0);
const all = ref(false);
const scoped = computed(() => !!nested.value && !parent.value && searching.value);
const everyLevel = computed(() => scoped.value && all.value);
const stacked = useStacked();
const title = computed(() => {
  const label = text(collection.value.label) ?? name;
  if (!parent.value) return label;
  return props.path.at(-1)!.title || t(props.loading ? "common.loading" : "common.untitled");
});
const isActive = (id: string) => id === props.openId || (id === props.nextId && !everyLevel.value);
const changeView = inject(changeViewKey, undefined);
const nestedLabels = useNestedLabels(() => collection.value);
const { counts, refresh: refreshCounts } = useNestedCounts(
  name,
  () => collection.value,
  () => localeOptions.value,
);
const newRoute = computed(() => ({
  path: `${CONTENT}/collections/${name}/new`,
  query: levelQuery(parent.value),
}));
const sort = computed({
  get: () => picked.value ?? defaultSort.value,
  set: (value: string) => {
    if (value !== sort.value) startOver();
    picked.value = value;
  },
});

// The browser remembers the layout per collection.
const LAYOUTS: PaneLayout[] = ["compact", "normal", "detailed"];
const storedLayout = useStorage(`tenon-pane-layout:${name}`, "normal", undefined, {
  onError: () => {},
});
const layout = computed<PaneLayout>({
  get: () =>
    LAYOUTS.includes(storedLayout.value as PaneLayout)
      ? (storedLayout.value as PaneLayout)
      : "normal",
  set: (value) => (storedLayout.value = value),
});

// The detailed layout lists the table's columns under the title with their labels. A long value wraps to two lines.
// The title is the row itself and the status sits at its end. Images, long text and values without a short form do not
// fit, so they are not offered.
const { available, columns, visible } = useTableColumns(name, () => collection.value);
const listable = (c: TableColumn) =>
  c.key !== titleKey.value &&
  !["status", "media", "other"].includes(c.kind) &&
  c.field?.type !== "textarea";
const pickable = computed(() => available.value.filter(listable));
const titleColumn = computed(() => available.value.find((c) => c.key === titleKey.value));
const sorts = computed<PaneSort[]>(() => [
  ...(collection.value.orderable ? [{ value: "custom", label: t("documents.sortCustom") }] : []),
  ...(titleColumn.value?.sortable ? [{ value: "title", label: t("documents.sortName") }] : []),
  { value: "updatedAt", label: t("documents.sortEdited") },
  { value: "createdAt", label: t("documents.sortCreated") },
]);
const fields = computed(() => columns.value.filter(listable));
const toggleField = (key: string, on: boolean) =>
  (visible.value = on ? [...visible.value, key] : visible.value.filter((k) => k !== key));
const isEmpty = (value: unknown) =>
  value == null || value === "" || (Array.isArray(value) && !value.length);

const rows = computed(() =>
  docs.value.map((d) => ({
    id: d.id as string,
    doc: d,
    title: String(d[titleKey.value] || "") || t("common.untitled"),
    updatedAt: d.updatedAt as string,
    translated: isTranslated(d),
    publishedAt: d.publishedAt,
    hasDraft: d.hasDraft,
    sharedDraft: d.sharedDraft,
    scheduled: props.scheduled.get(d.id),
    nested: counts.value[d.id] ?? 0,
    inside: everyLevel.value ? insideOf(d) : undefined,
    thumbnail: thumbnailKey.value ? populatedFiles(d[thumbnailKey.value])[0] : undefined,
  })),
);

const hasChevrons = computed(() => rows.value.some((row) => row.nested));

// The title of the parent a row of every level sits in, populated for that view.
function insideOf(d: Doc) {
  const parent = nested.value && d[nested.value.parent];
  if (!parent || typeof parent !== "object") return undefined;
  return String(parent[titleField(collection.value)] || "") || t("common.untitled");
}

// The title and the custom order go first to last, the times newest first.
function sortParam(value: string) {
  if (value === "title") return titleKey.value;
  if (value === "custom") return "custom";
  return `-${value}`;
}

const searchWhere = computed(() =>
  buildWhere(
    { filters: filters.value, q: searched.value },
    available.value,
    titleColumn.value?.kind === "text" ? titleKey.value : undefined,
    timeZone.value,
  ),
);

// The server filters, searches the title and sorts, because the list loads in chunks.
const options = computed(() => {
  const populate = {
    ...(layout.value === "detailed" && populateFor(fields.value)),
    ...(thumbnailKey.value && { [thumbnailKey.value]: true }),
    ...(everyLevel.value && nested.value && { [nested.value.parent]: true }),
  };
  return {
    where: {
      ...searchWhere.value,
      ...(!everyLevel.value && levelWhere(nested.value, parent.value)),
    },
    sort: sortParam(sort.value),
    populate: Object.keys(populate).length ? populate : false,
    ...localeOptions.value,
  };
});

const CHUNK = 50;
const busy = ref(false);
const done = ref(false);
const failure = ref("");

// A later load wins, so a quick language switch shows the last one. `offset` 0 replaces the rows, any other appends.
let loads = 0;
async function loadDocs(offset: number, limit: number) {
  const at = ++loads;
  busy.value = true;
  try {
    const found: Doc[] = await client.find(name, { ...options.value, offset, limit } as never);
    if (at !== loads) return;
    docs.value = offset ? [...docs.value, ...found] : found;
    done.value = found.length < limit;
    void refreshCounts(docs.value.map((d) => d.id as string));
    failure.value = "";
  } catch (e) {
    if (at === loads) failure.value = errorMessage(e);
  } finally {
    if (at === loads) {
      busy.value = false;
      loading.value = false;
    }
  }
}

// The skeleton replaces the rows, because the next ones are others. `loadDocs()` MUST follow.
// A load on its way is dropped.
function startOver() {
  loads++;
  loading.value = true;
  docs.value = [];
}

// A reload after a save keeps as many rows as are on show, so the list does not shrink under the editor.
function reload(limit = docs.value.length) {
  return loadDocs(0, Math.max(limit, CHUNK));
}
defineExpose({ reload: () => reload() });
// Another search, filter or language lists other documents, so the list starts over. A reload after a save or a
// move, or with other columns, keeps the rows on show until the new ones are there. A picked sort starts over in `sort`.
const listed = computed(() => JSON.stringify([options.value.where, localeOptions.value]));
// `undefined` while the default order is unknown: nothing loads before it.
const request = computed(() =>
  hasOrder.value === undefined ? undefined : JSON.stringify(options.value),
);
// One watcher, because `startOver()` drops the load on its way and so MUST run before the new one.
watch(
  [listed, request],
  ([nowListed, nowRequest], [wasListed, wasRequest]) => {
    if (wasListed !== undefined && nowListed !== wasListed) startOver();
    if (nowRequest !== undefined && nowRequest !== wasRequest) void reload(CHUNK);
  },
  { immediate: true },
);

// While a search covers the top level alone, the hint counts its matches in the other levels.
const others = ref(0);
let hints = 0;
watch(
  () => JSON.stringify([searchWhere.value, localeOptions.value, scoped.value, all.value]),
  async () => {
    const at = ++hints;
    others.value = 0;
    if (!scoped.value || all.value) return;
    const where = searchWhere.value;
    const read = localeOptions.value;
    try {
      const [every, here] = await Promise.all([
        client.count(name as never, { where, ...read } as never),
        client.count(
          name as never,
          {
            where: { ...where, ...levelWhere(nested.value, undefined) },
            ...read,
          } as never,
        ),
      ]);
      if (at === hints) others.value = Math.max(every - here, 0);
    } catch {
      // The list works without the hint.
    }
  },
  { immediate: true },
);

// The next chunk loads while the end of the list is in view, again after each chunk until the view is full.
const end = ref<HTMLElement>();
const atEnd = useElementVisibility(end);
watch([atEnd, busy], () => {
  if (atEnd.value && !busy.value && !done.value && !failure.value) {
    void loadDocs(docs.value.length, CHUNK);
  }
});

// In the custom order, each document the editor MAY update moves by drag and drop. In another order, a move first saves
// that order as the custom order, which needs `update` on every document, and the list then shows the custom order.
const customOrder = computed(() => sort.value === "custom");
// A search of every level lists documents of several levels, and a move only orders the documents of one.
const canOrder = (doc: Doc) => {
  if (!collection.value.orderable || hasOrder.value === undefined || everyLevel.value) return false;
  if (customOrder.value) return can(collection.value, "update", doc);
  return canAll(collection.value, "update");
};
const list = ref<HTMLElement>();
// In a nested collection, a move orders the documents of its level, as the list shows them in its language.
const reorder = useReorder(name, docs, () => reload(), hasOrder, {
  read: () => (nested.value && collection.value.localized ? localeOptions.value : undefined),
  replace: () =>
    nested.value
      ? { title: t("nested.replaceOrder"), text: t("nested.replaceOrderText") }
      : undefined,
});
async function move(from: number, to: number) {
  const shown = customOrder.value
    ? undefined
    : { sort: sortParam(sort.value) ?? "-updatedAt", ...localeOptions.value };
  if ((await reorder(from, to, shown)) && shown) picked.value = undefined;
}
const pane = useTemplateRef("pane");
const levelDrag = inject(levelDragKey)!;
const level: DragLevel = {
  path: () => props.path,
  pane: () => pane.value?.$el,
  list: () => list.value,
  rows: () => rows.value,
  closed: () =>
    loading.value ||
    !!props.loading ||
    !!props.missing ||
    everyLevel.value ||
    hasOrder.value === undefined,
  searching: () => searching.value,
  ordered: () => customOrder.value,
  complete: () => done.value,
  canOrder,
  reorder: move,
};
levelDrag.register(level);
const canMove = (doc: Doc) => levelDrag.movable(level, doc);
const keyShortcuts = computed(
  () => `Alt+ArrowUp Alt+ArrowDown${nested.value ? " Alt+ArrowLeft Alt+ArrowRight" : ""}`,
);
const dragging = computed(() => levelDrag.drag.value);
const dropPlace = computed(() => dragging.value?.place);
const isDropParent = (id: string) => dropPlace.value?.parent?.id === id;
// Rows that load or move during a drag change what is under the pointer.
watch(rows, () => levelDrag.update(), { flush: "post" });

type Row = (typeof rows.value)[number];
const stepTo = (row: Row) => [...props.path, { id: row.id, title: row.title }];
const levelOfRow = (row: Row) =>
  everyLevel.value ? (parentIdOf(row.doc[nested.value!.parent]) ?? undefined) : parent.value;
// The level of a row, `1` for the top level. A result of every level only knows whether it has a parent.
const depthOf = (row: Row) => (everyLevel.value ? (row.inside ? 2 : 1) : props.path.length + 1);
// A document with nested documents opens their level too, any other one keeps its own. A result of every level leads to
// where it sits, which this pane does not know the path to. On a phone, the document opens alone, so Back leads to the
// list it was picked from.
function openRow(row: Row) {
  if (!row.nested || stacked.value) return emit("open", row.id, levelOfRow(row));
  emit("open", row.id, row.id, everyLevel.value ? undefined : stepTo(row));
}
const openNested = (row: Row) => emit("level", row.id, everyLevel.value ? undefined : stepTo(row));

async function duplicate(row: Row) {
  try {
    const created = await client.duplicate(name, row.id);
    void reload();
    emit("open", created.id, levelOfRow(row));
  } catch (e) {
    toast.error(errorMessage(e));
  }
}
</script>

<template>
  <Pane
    ref="pane"
    :title="title"
    :data-drop-end="dropPlace?.end === level || undefined"
    class="data-drop-end:bg-info/10"
    :storage-key="path.length ? `collection-list-${path.length}` : 'collection-list'"
    :data-testid="`level-pane-${parent ?? 'top'}`"
  >
    <template v-if="stacked && parent" #title>
      <LevelCrumbs
        :collection="text(collection.label) ?? name"
        :steps="path"
        :loading="loading"
        @go="(id) => emit('level', id)"
      />
    </template>
    <template #actions>
      <Button
        v-if="can(collection, 'create') && !missing"
        as-child
        variant="ghost"
        size="icon-sm"
        data-testid="level-new"
        :aria-label="t('documents.new')"
      >
        <RouterLink :to="newRoute"><Icon name="plus" /></RouterLink>
      </Button>
      <PaneMenuOptions
        v-model:sort="sort"
        v-model:layout="layout"
        :sorts="sorts"
        :default-sort="defaultSort"
      >
        <template v-if="layout === 'detailed' && pickable.length">
          <DropdownMenuSeparator />
          <DropdownMenuLabel>{{ t("pane.fields") }}</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            v-for="c in pickable"
            :key="c.key"
            :model-value="visible.includes(c.key)"
            :data-testid="`pane-field-${c.key}`"
            @update:model-value="toggleField(c.key, $event)"
            @select.prevent
          >
            {{ columnLabel(c) }}
          </DropdownMenuCheckboxItem>
        </template>
        <template v-if="changeView">
          <DropdownMenuSeparator />
          <DropdownMenuItem data-testid="switch-view" @select="changeView('table')">
            <Icon name="table" />{{ t("documents.tableView") }}
          </DropdownMenuItem>
        </template>
      </PaneMenuOptions>
    </template>
    <div>
      <PaneSearch v-model="search">
        <TableFilterMenu
          compact
          :columns="available"
          :label="columnLabel"
          :choices="choices"
          @add="(f) => (filters = putFilter(filters, f))"
        />
      </PaneSearch>
      <div
        v-if="filters.length"
        class="border-border flex flex-wrap items-center gap-1 border-b px-3 py-1.5"
      >
        <TableFilterChips
          :filters="filters"
          :columns="available"
          :label="columnLabel"
          :choices="choices"
          @remove="(f) => (filters = filters.filter((x) => x !== f))"
          @change="(from, to) => (filters = putFilter(filters, to, from))"
        />
      </div>
      <LevelScope v-if="scoped" v-model:all="all" :others="others" />
      <PaneMenu :layout="layout">
        <div
          v-if="loading"
          role="status"
          :aria-label="t('common.loading')"
          class="flex flex-col gap-1.5"
          data-testid="pane-loading"
        >
          <PaneMenuSkeleton />
        </div>
        <template v-else>
          <!-- The row is no anchor: an anchor MUST NOT hold the menu button. -->
          <div
            ref="list"
            :class="['flex flex-col gap-1.5', dragging && 'cursor-grabbing select-none']"
            data-testid="pane-list"
            @pointerdown="levelDrag.onPointerdown($event, level)"
          >
            <PaneMenuItem
              v-for="(doc, index) in rows"
              :key="doc.id"
              :data-testid="`pane-item-${doc.id}`"
              as="div"
              role="link"
              tabindex="0"
              :data-key="doc.id"
              :data-drag-handle="canMove(doc.doc) || undefined"
              :data-drop-parent="isDropParent(doc.id) || undefined"
              :aria-keyshortcuts="canMove(doc.doc) ? keyShortcuts : undefined"
              :class="[
                'focus-visible:ring-ring/50 data-drop-parent:bg-info/10! outline-none focus-visible:ring-2 [&_[data-slot=pane-menu-item-end]]:opacity-100',
                !dragging && 'cursor-pointer',
                dragging?.key === doc.id && 'opacity-40',
              ]"
              :icon="collection.nav?.icon ?? 'file-text'"
              :subtitle="ago(doc.updatedAt, adminLocale)"
              :active="isActive(doc.id)"
              :aria-current="isActive(doc.id) || undefined"
              @click="openRow(doc)"
              @keydown.enter.self="openRow(doc)"
              @keydown="canMove(doc.doc) && levelDrag.step($event, level, index)"
            >
              {{ doc.title }}
              <template v-if="thumbnailKey" #icon>
                <MediaThumb
                  v-if="doc.thumbnail"
                  :doc="doc.thumbnail as never"
                  sizes="40px"
                  class="size-full"
                  :data-testid="`thumb-${doc.id}`"
                />
                <Icon
                  v-else
                  :name="collection.nav?.icon ?? 'file-text'"
                  class="text-xs opacity-70"
                />
              </template>
              <template v-if="layout !== 'detailed' && doc.inside" #subtitle>
                {{ t("nested.inside", { title: doc.inside }) }}
              </template>
              <template v-else-if="layout === 'detailed' && fields.length" #subtitle>
                <span
                  class="mt-1 grid grid-cols-[auto_minmax(0,2fr)] gap-x-4 gap-y-0.5"
                  :data-testid="`pane-fields-${doc.id}`"
                >
                  <template v-for="c in fields" :key="c.key">
                    <span :title="columnLabel(c)" class="max-w-16 truncate opacity-70">{{
                      columnLabel(c)
                    }}</span>
                    <span
                      class="wrap-break-words line-clamp-2"
                      :data-testid="`pane-value-${doc.id}-${c.key}`"
                    >
                      <template v-if="isEmpty(doc.doc[c.key])">—</template>
                      <template v-else-if="c.kind === 'datetime' && !c.field">{{
                        ago(doc.doc[c.key], adminLocale)
                      }}</template>
                      <TableCellValue v-else :column="c" :value="doc.doc[c.key]" />
                    </span>
                  </template>
                </span>
                <span v-if="doc.inside" class="mt-1 block truncate">{{
                  t("nested.inside", { title: doc.inside })
                }}</span>
              </template>
              <template #end>
                <span class="flex items-center gap-1.5">
                  <!-- With a mouse, the menu takes no space until the row is hovered or has the focus. -->
                  <span
                    v-if="can(collection, 'create')"
                    class="flex has-data-[state=open]:w-6 has-data-[state=open]:opacity-100 pointer-fine:w-0 pointer-fine:opacity-0 pointer-fine:group-focus-within/pane-menu-item:w-6 pointer-fine:group-focus-within/pane-menu-item:opacity-100 pointer-fine:group-hover/pane-menu-item:w-6 pointer-fine:group-hover/pane-menu-item:opacity-100"
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger as-child>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          :aria-label="t('documents.actions')"
                          :data-testid="`row-menu-${doc.id}`"
                          @click.stop
                        >
                          <Icon name="ellipsis" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem @select="duplicate(doc)">
                          <Icon name="copy" />{{ t("documents.duplicate") }}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          v-if="canNest(nested, depthOf(doc))"
                          :data-testid="`nested-add-${doc.id}`"
                          @select="emit('add', stepTo(doc))"
                        >
                          <Icon name="plus" />{{ nestedLabels.add() }}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </span>
                  <NestedCount
                    v-if="doc.nested && !stacked"
                    :count="doc.nested"
                    :label="nestedLabels.count(doc.nested)"
                    :data-testid="`nested-count-${doc.id}`"
                  />
                  <span v-if="!doc.translated" class="text-muted-foreground text-xs">
                    {{ t("common.notTranslated") }}
                  </span>
                  <template v-else-if="collection.drafts !== false">
                    <PublicationStatus :doc="doc" :scheduled="doc.scheduled" compact />
                  </template>
                  <!-- On a phone, the row opens the document and this button its nested documents. -->
                  <Button
                    v-if="doc.nested && stacked"
                    type="button"
                    variant="outline"
                    :class="[
                      'min-w-11 gap-1 px-2 text-xs tabular-nums',
                      layout === 'compact' ? 'h-7' : 'h-8',
                    ]"
                    :aria-label="`${nestedLabels.view()} (${doc.nested})`"
                    :data-testid="`nested-open-${doc.id}`"
                    @click.stop="openNested(doc)"
                  >
                    <span class="inline-block">{{ doc.nested }}</span>
                    <Icon name="chevron-right" class="cn-rtl-flip opacity-50" />
                  </Button>
                  <Icon
                    v-else-if="doc.nested"
                    name="chevron-right"
                    class="cn-rtl-flip opacity-50"
                    :data-testid="`nested-chevron-${doc.id}`"
                  />
                  <!-- Keeps the status of every row in one line. A list without chevrons needs no space for them. -->
                  <span
                    v-else-if="hasChevrons"
                    :class="stacked ? 'w-11' : 'w-[1.2em]'"
                    :data-testid="`nested-space-${doc.id}`"
                  />
                </span>
              </template>
            </PaneMenuItem>
          </div>
          <div v-show="!done && !failure" ref="end" data-testid="pane-more">
            <PaneMenuSkeleton :rows="1" />
          </div>
          <p v-if="failure" class="text-destructive px-2 py-2 text-sm" role="alert">
            {{ failure }}
          </p>
          <div
            v-else-if="done && !rows.length && parent && !searching"
            class="text-muted-foreground flex flex-col items-start gap-2 px-2 py-2 text-sm"
            data-testid="pane-empty"
          >
            <p>{{ missing ? t("nested.missing") : nestedLabels.empty() }}</p>
            <Button
              v-if="can(collection, 'create') && !missing && canNest(nested, path.length)"
              as-child
              variant="outline"
              size="sm"
              data-testid="level-empty-add"
            >
              <RouterLink :to="newRoute"><Icon name="plus" />{{ nestedLabels.add() }}</RouterLink>
            </Button>
          </div>
          <p v-else-if="done && !rows.length" class="text-muted-foreground px-2 py-2 text-sm">
            {{ t(search || filters.length ? "common.noMatches" : "common.nothingYet") }}
          </p>
        </template>
      </PaneMenu>
    </div>
  </Pane>
</template>
