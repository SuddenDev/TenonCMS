<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { useElementVisibility, useStorage, watchDebounced } from "@vueuse/core";
import { computed, provide, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { toast } from "vue-sonner";
import { can, canAll } from "@/shared/access";
import { client, schema } from "@/shared/api";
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
  Icon,
  type PaneLayout,
  type PaneSort,
} from "@/shared";
import { useSortableRows } from "@/shared/composables/useSortableRows";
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
import { useKeptPane } from "@/modules/documents/composables/useKeptPane";
import { useListLocale } from "@/modules/documents/composables/useListLocale";
import { useHasCustomOrder, useReorder } from "@/modules/documents/composables/useReorder";
import { useScheduledByDoc } from "@/modules/documents/composables/useScheduledByDoc";
import { useNestedCounts } from "@/modules/documents/composables/useNestedCounts";
import { useNestedLabels } from "@/modules/documents/composables/useNestedLabels";
import { useLevelChain } from "@/modules/documents/composables/useLevelChain";
import {
  type Level,
  levelOf,
  levelQuery,
  levelRoute,
  levelWhere,
} from "@/modules/documents/nested";
import LevelCrumbs from "@/modules/documents/components/LevelCrumbs.vue";
import LevelScope from "@/modules/documents/components/LevelScope.vue";
import { reloadKey, titleField } from "@/modules/documents/fields";
import { populatedFiles, populateFor } from "@/modules/documents/table/cells";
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

const { t, locale: adminLocale } = useI18n();
const route = useRoute();
const router = useRouter();
const name = route.params.name as string;
const collection = computed(() => schema.value.collections?.[name]);
const { timeZone } = useTimeZone();
const choices = useChoices();
const columnLabel = useColumnLabel();
const { localeOptions, isTranslated } = useListLocale(() => collection.value);
const titleKey = computed(() => collection.value && titleField(collection.value));
const thumbnailKey = computed(() => collection.value?.thumbnailField);

const docs = ref<Doc[]>([]);
const { scheduled, refresh: refreshScheduled } = useScheduledByDoc(name, () => collection.value);
const loading = ref(true);
const search = ref("");
const searched = ref("");
watchDebounced(search, (value) => (searched.value = value), { debounce: 300 });
const filters = ref<TableFilter[]>([]);
// The custom order once the collection has one, else the last edited first. `picked` is the editor's choice.
const hasOrder = useHasCustomOrder(name, () => !!collection.value?.orderable);
const defaultSort = computed(() =>
  collection.value?.orderable && hasOrder.value ? "custom" : "updatedAt",
);
const picked = ref<string>();

// A nested collection lists one level at a time: the top level, or the nested documents of `?parent=`. A search or
// filter covers the current level, or every level with `?levels=all`. Its rows show where they sit then.
const nested = computed(() => collection.value?.nested);
const level = computed(() => levelOf(route.query));
const searching = computed(() => !!searched.value.trim() || filters.value.length > 0);
const everyLevel = computed(() => !!nested.value && searching.value && level.value.all);
const nestedLabels = useNestedLabels(() => collection.value);
const { counts, refresh: refreshCounts } = useNestedCounts(
  name,
  () => collection.value,
  () => localeOptions.value,
);
const chain = useLevelChain(
  name,
  () => collection.value,
  () => level.value.parent,
  () => localeOptions.value,
);
// A new level closes the open document. A search scope keeps it.
const goLevel = (next: Level) =>
  router.push(
    levelRoute(name, { id: route.params.id as string | undefined, query: route.query }, next),
  );
const docRoute = (id: string) => ({
  path: `${CONTENT}/collections/${name}/${id}`,
  query: levelQuery(level.value),
});
const newRoute = (parent = level.value.parent) => ({
  path: `${CONTENT}/collections/${name}/new`,
  query: levelQuery({ parent, all: false }),
});
// A new level starts without the search and filters of the one before.
// The search clears without its delay, so the level does not load with it first.
watch(
  () => level.value.parent,
  () => {
    search.value = searched.value = "";
    filters.value = [];
  },
);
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
const { available, columns, visible } = useTableColumns(
  name,
  () => collection.value ?? { fields: {} },
);
const listable = (c: TableColumn) =>
  c.key !== titleKey.value &&
  !["status", "media", "other"].includes(c.kind) &&
  c.field?.type !== "textarea";
const pickable = computed(() => available.value.filter(listable));
const titleColumn = computed(() => available.value.find((c) => c.key === titleKey.value));
const sorts = computed<PaneSort[]>(() => [
  ...(collection.value?.orderable ? [{ value: "custom", label: t("documents.sortCustom") }] : []),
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
    title: String(d[titleKey.value ?? ""] || "") || t("common.untitled"),
    updatedAt: d.updatedAt as string,
    translated: isTranslated(d),
    publishedAt: d.publishedAt,
    hasDraft: d.hasDraft,
    sharedDraft: d.sharedDraft,
    scheduled: scheduled.value.get(d.id),
    nested: counts.value[d.id] ?? 0,
    inside: everyLevel.value ? insideOf(d) : undefined,
    thumbnail: thumbnailKey.value ? populatedFiles(d[thumbnailKey.value])[0] : undefined,
  })),
);

// The title of the parent a row of every level sits in, populated for that view.
function insideOf(d: Doc) {
  const parent = nested.value && d[nested.value.parent];
  if (!parent || typeof parent !== "object" || !collection.value) return undefined;
  return String(parent[titleField(collection.value)] || "") || t("common.untitled");
}

useHead({ title: () => text(collection.value?.label) ?? name });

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
    where: { ...searchWhere.value, ...levelWhere(nested.value, level.value, searching.value) },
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
    if (at === loads) failure.value = (e as Error).message;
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
  refreshScheduled();
  return loadDocs(0, Math.max(limit, CHUNK));
}
provide(reloadKey, () => void reload());
// Another level, search, filter or language lists other documents, so the list starts over. A reload after a save or a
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

// While a search covers the current level, the hint counts its matches in the other levels.
const others = ref(0);
let hints = 0;
watch(
  () => JSON.stringify([searchWhere.value, level.value, localeOptions.value, searching.value]),
  async () => {
    const at = ++hints;
    others.value = 0;
    if (!nested.value || !searching.value || level.value.all) return;
    const where = searchWhere.value;
    const read = localeOptions.value;
    try {
      const [every, here] = await Promise.all([
        client.count(name as never, { where, ...read } as never),
        client.count(
          name as never,
          {
            where: { ...where, ...levelWhere(nested.value, level.value, true) },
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
const movable = computed(
  () =>
    !!collection.value?.orderable &&
    hasOrder.value !== undefined &&
    !(nested.value && level.value.all && searching.value),
);
const canMove = (doc: Doc) => {
  if (!movable.value) return false;
  if (customOrder.value) return can(collection.value, "update", doc);
  return canAll(collection.value, "update");
};
const list = ref<HTMLElement>();
// In a nested collection, a move orders the documents of its level, as the list shows them in its language.
const reorder = useReorder(name, docs, () => reload(), hasOrder, {
  read: () => (nested.value && collection.value?.localized ? localeOptions.value : undefined),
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
const { step } = useSortableRows(() => (movable.value ? list.value : undefined), move);

const pane = useKeptPane();

const openDocument = (id: string) => router.push(docRoute(id));

async function duplicate(id: string) {
  try {
    const created = await client.duplicate(name, id);
    void reload();
    await openDocument(created.id);
  } catch (e) {
    toast.error((e as Error).message);
  }
}
</script>

<template>
  <template v-if="collection">
    <Pane :title="text(collection.label) ?? name" storage-key="collection-list">
      <template #actions>
        <Button
          v-if="can(collection, 'create')"
          as-child
          variant="ghost"
          size="icon-sm"
          :aria-label="t('documents.new')"
        >
          <RouterLink :to="newRoute()"><Icon name="plus" /></RouterLink>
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
        </PaneMenuOptions>
      </template>
      <div>
        <LevelCrumbs
          v-if="nested && level.parent"
          :collection="text(collection.label) ?? name"
          :steps="chain.steps.value"
          :loading="chain.loading.value"
          @go="(parent) => goLevel({ parent, all: false })"
        />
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
        <LevelScope
          v-if="nested && searching"
          :all="level.all"
          :others="others"
          @update:all="(all) => goLevel({ parent: level.parent, all })"
        />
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
            <div ref="list" class="flex flex-col gap-1.5" data-testid="pane-list">
              <PaneMenuItem
                v-for="(doc, index) in rows"
                :key="doc.id"
                :data-testid="`pane-item-${doc.id}`"
                as="div"
                role="link"
                tabindex="0"
                :data-drag-handle="canMove(doc.doc) || undefined"
                :aria-keyshortcuts="canMove(doc.doc) ? 'Alt+ArrowUp Alt+ArrowDown' : undefined"
                class="focus-visible:ring-ring/50 cursor-pointer outline-none focus-visible:ring-2 [&_[data-slot=pane-menu-item-end]]:opacity-100"
                :icon="collection.nav?.icon ?? 'file-text'"
                :subtitle="ago(doc.updatedAt, adminLocale)"
                :active="route.params.id === doc.id"
                @click="openDocument(doc.id)"
                @keydown.enter.self="openDocument(doc.id)"
                @keydown="canMove(doc.doc) && step($event, index)"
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
                <template v-if="layout !== 'detailed' && (doc.nested || doc.inside)" #subtitle>
                  <span class="flex min-w-0 items-center gap-1.5">
                    <span class="truncate">{{
                      doc.inside
                        ? t("nested.inside", { title: doc.inside })
                        : ago(doc.updatedAt, adminLocale)
                    }}</span>
                    <span
                      v-if="doc.nested"
                      class="bg-info/10 text-info inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-medium whitespace-nowrap"
                      :data-testid="`nested-count-${doc.id}`"
                    >
                      {{ nestedLabels.count(doc.nested) }}
                    </span>
                  </span>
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
                  <span
                    v-if="doc.nested"
                    class="bg-info/10 text-info mt-2 inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-medium whitespace-nowrap"
                    :data-testid="`nested-count-${doc.id}`"
                  >
                    <Icon name="list-tree" />
                    {{ nestedLabels.count(doc.nested) }}
                  </span>
                </template>
                <template #end>
                  <span class="flex items-center gap-2">
                    <span
                      v-if="layout === 'compact' && doc.nested"
                      class="bg-info/10 text-info inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-medium whitespace-nowrap"
                      :data-testid="`nested-count-${doc.id}`"
                    >
                      {{ nestedLabels.count(doc.nested) }}
                    </span>
                    <DropdownMenu v-if="can(collection, 'create') || doc.nested">
                      <DropdownMenuTrigger as-child>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          :aria-label="t('documents.actions')"
                          :data-testid="`row-menu-${doc.id}`"
                          @click.stop
                          class="transition-opacity data-[state=open]:opacity-100 pointer-fine:opacity-0 pointer-fine:group-focus-within/pane-menu-item:opacity-100 pointer-fine:group-hover/pane-menu-item:opacity-100"
                        >
                          <Icon name="ellipsis" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          v-if="can(collection, 'create')"
                          @select="duplicate(doc.id)"
                        >
                          <Icon name="copy" />{{ t("documents.duplicate") }}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          v-if="nested && doc.nested"
                          :data-testid="`nested-view-${doc.id}`"
                          @select="goLevel({ parent: doc.id, all: false })"
                        >
                          <Icon name="list-tree" />{{ nestedLabels.view() }}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          v-if="nested && can(collection, 'create')"
                          :data-testid="`nested-add-${doc.id}`"
                          @select="router.push(newRoute(doc.id))"
                        >
                          <Icon name="plus" />{{ nestedLabels.add() }}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <span v-if="!doc.translated" class="text-muted-foreground text-xs">
                      {{ t("common.notTranslated") }}
                    </span>
                    <template v-else-if="collection.drafts !== false">
                      <PublicationStatus :doc="doc" :scheduled="doc.scheduled" compact />
                    </template>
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
              v-else-if="done && !rows.length && level.parent && !searching"
              class="text-muted-foreground flex flex-col items-start gap-2 px-2 py-2 text-sm"
              data-testid="pane-empty"
            >
              <p>{{ chain.missing.value ? t("nested.missing") : nestedLabels.empty() }}</p>
              <Button
                v-if="can(collection, 'create') && !chain.missing.value"
                as-child
                variant="outline"
                size="sm"
                data-testid="level-empty-add"
              >
                <RouterLink :to="newRoute()"
                  ><Icon name="plus" />{{ nestedLabels.add() }}</RouterLink
                >
              </Button>
            </div>
            <p v-else-if="done && !rows.length" class="text-muted-foreground px-2 py-2 text-sm">
              {{ t(search || filters.length ? "common.noMatches" : "common.nothingYet") }}
            </p>
          </template>
        </PaneMenu>
      </div>
    </Pane>
    <RouterView v-slot="{ Component }">
      <component :is="Component" v-if="Component" :key="pane" />
      <div
        v-else
        class="text-muted-foreground hidden flex-1 items-center justify-center text-sm sm:flex"
      >
        {{ t("documents.selectDocument") }}
      </div>
    </RouterView>
  </template>
</template>
