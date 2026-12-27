<script setup lang="ts">
import { withLinkedDeletion, DeletionCancelled } from "@/shared/linked-deletion";
import PaneExpandButton from "@/shared/components/pane/PaneExpandButton.vue";
import { CONTENT } from "@/shared/options";
import { useHead } from "@unhead/vue";
import { computed, inject, nextTick, provide, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { text } from "@/shared/i18n";
import { useRoute, useRouter } from "vue-router";
import { client, CmsError, schema, type Data, type Fields } from "@/shared/api";
import { askConfirm } from "@/shared/composables/useAction";
import { can } from "@/shared/access";
import { titleField } from "@/modules/documents/fields/fields";
import {
  keepPaneKey,
  openRefKey,
  ownerKey,
  reloadKey,
  tableBackKey,
} from "@/modules/documents/context";
import DocCrumbs from "@/modules/documents/components/DocCrumbs.vue";
import DocForm from "@/modules/documents/components/DocForm.vue";
import DocSkeleton from "@/modules/documents/components/DocSkeleton.vue";
import DocActions from "@/modules/documents/components/DocActions.vue";
import VersionHistory from "@/modules/documents/components/VersionHistory.vue";
import StatusBadges from "@/modules/documents/components/StatusBadges.vue";
import { useTranslations } from "@/modules/documents/composables/useTranslations";
import type { SyncChoice } from "@core/content/writes/sync-structure";
import { useLock } from "@/modules/documents/composables/useLock";
import LockNotice from "@/modules/documents/components/LockNotice.vue";
import NestedItemsNotice from "@/modules/documents/components/NestedItemsNotice.vue";
import ParentNotice from "@/modules/documents/components/ParentNotice.vue";
import ScheduledNotice from "@/modules/documents/components/ScheduledNotice.vue";
import ScheduleDialog from "@/modules/documents/components/ScheduleDialog.vue";
import PreviewButtons from "@/modules/documents/components/PreviewButtons.vue";
import { useSchedules } from "@/modules/documents/composables/useSchedules";
import { registerOpenDoc } from "@/modules/documents/composables/useOpenDocs";
import { useUnsavedGuard } from "@/modules/documents/composables/useUnsavedGuard";
import { useLevelChain } from "@/modules/documents/levels/composables/useLevelChain";
import { useLevelFollow } from "@/modules/documents/levels/composables/useLevelFollow";
import { useNestedCounts } from "@/modules/documents/levels/composables/useNestedCounts";
import {
  parentsChanged,
  useParentGate,
} from "@/modules/documents/levels/composables/useParentGate";
import { useNestedLabels } from "@/modules/documents/levels/composables/useNestedLabels";
import { useListLocale } from "@/modules/documents/composables/useListLocale";
import { writeState } from "@/modules/documents/table/url-state";
import {
  canNest,
  levelOf,
  levelQuery,
  levelRoute,
  parentIdOf,
} from "@/modules/documents/levels/nested";
import { Pane } from "@/shared/components/pane";
import { useLocale } from "@/shared/composables/useLocale";
import { usePerspective } from "@/shared/composables/usePerspective";
import { useStacked } from "@/shared/composables/usePanes";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import PaneActionsSeparator from "@/shared/components/pane/PaneActionsSeparator.vue";
import WithTooltip from "@/shared/components/WithTooltip.vue";

// `closable`: a reference pane. It shows a close button and leaves the page title alone.
// `open`: opens a reference of this pane to its right.
// `previewing`: the pane sits next to the preview, so it shows no preview button.
const props = withDefaults(
  defineProps<{
    name: string;
    id: string;
    closable?: boolean;
    open?: (collection: string, id: string) => void;
    previewing?: boolean;
    min?: number;
    max?: number;
    grow?: boolean;
    width?: number;
    handle?: "left" | "right";
  }>(),
  { min: 448, grow: true, width: undefined, handle: "right" },
);
// `saved`: after every save, draft save, publish and discard.
const emit = defineEmits<{
  close: [];
  deleted: [];
  saved: [doc?: Record<string, unknown>];
  change: [data: Record<string, unknown>];
}>();
// `doc` is the latest saved document. `initial` is what the form shows; a draft save leaves it, so typing goes on.
const { t } = useI18n();
const doc = ref<Record<string, unknown> | null>(null);
const initial = ref<Record<string, unknown>>({});
// Why the document did not load. Without it and without `doc`, the document is loading.
const failure = ref("");

const router = useRouter();
const route = useRoute();
const reloadList = inject(reloadKey, () => {});
// MUST run after every write of this pane.
function reload() {
  parentsChanged();
  reloadList();
}
const keepPane = inject(keepPaneKey, () => {});
const back = inject(tableBackKey, undefined);
// The table keeps its sort and filters in the query, so a path to a document of the same collection carries it. The pane
// list of a nested collection keeps its level there.
// In the table, `parent` only starts a new document, so the document's own path leaves it out.
const docPath = (id: string) => {
  const { parent: _, ...table } = router.currentRoute.value.query;
  return {
    path: `${CONTENT}/collections/${props.name}/${id}`,
    query: back?.value ? table : levelQuery(levelOf(router.currentRoute.value.query)),
  };
};
// The breadcrumb leads back to the table. A reference pane has none.
const crumbs = computed(() => (props.closable ? undefined : back?.value));
if (props.open) provide(openRefKey, props.open);
// A new document gets its id from its first draft save and keeps this pane.
const docId = ref(props.id);
const isNew = computed(() => docId.value === "new");
// Custom fields load their server data for this document. A new one has no id until its first draft save.
provide(
  ownerKey,
  computed(() => ({ collection: props.name, ...(isNew.value ? {} : { id: docId.value }) })),
);
const collection = computed(() => schema.value.collections?.[props.name]);
// A new document opened in a level of a nested collection starts inside that level's document.
const startParent = () => {
  const nested = collection.value?.nested;
  const parent = levelOf(route.query);
  return nested && parent && !props.closable ? { [nested.parent]: parent } : {};
};
// A document with nested documents cannot be deleted. They count as in the list: an untranslated one counts with its
// default language, so the pane and the list's badge agree.
const listLocale = useListLocale(() => collection.value);
const nested = useNestedCounts(
  props.name,
  () => collection.value,
  () => listLocale.localeOptions.value,
);
const nestedCount = computed(() => nested.counts.value[docId.value] ?? 0);
const nestedLabels = useNestedLabels(() => collection.value);
const levelFollow = useLevelFollow(props.name);
const drafts = computed(() => collection.value?.drafts !== false);
// The Published view shows the live version. An edit there would replace the pending draft, so the form is inert.
const published = computed(() => drafts.value && usePerspective().perspective === "published");
// The form is inert, too, when the user MAY NOT create or change the document.
const editable = computed(() =>
  can(collection.value, isNew.value ? "create" : "update", doc.value ?? undefined),
);
// One editor at a time: the form is inert while someone else holds the lock.
const lock = useLock({
  claim: (takeover) => client.lock(props.name, docId.value, { takeover }),
  release: () => client.unlock(props.name, docId.value),
  active: () => !isNew.value && !published.value && editable.value,
  onRegain: load,
});
const readOnly = computed(() => published.value || !editable.value || !!lock.holder.value);
// The ways to the nested documents show for a saved document that has some, unless the pane next to it lists them.
const stackedPanes = useStacked();
const listedNext = computed(
  () => !back?.value && !stackedPanes.value && levelOf(route.query) === docId.value,
);
const hasNestedItems = computed(() => !isNew.value && nestedCount.value > 0 && !listedNext.value);
// The list of its nested documents takes the place of the document. The table has no levels, so it filters by
// the parent and keeps only its order.
function viewNested() {
  const id = docId.value;
  if (!back?.value) return router.push(levelRoute(props.name, id));

  const { ref: _, parent: __, ...table } = route.query;
  const sort = typeof table.sort === "string" ? table.sort : undefined;
  const filters = [{ key: collection.value!.nested!.parent, op: "in" as const, value: [id] }];
  return router.push({
    path: `${CONTENT}/collections/${props.name}`,
    query: writeState(table, { sort, q: "", page: 1, filters }),
  });
}
// The new document starts inside this one, and the list shows its level. The table keeps its query for the way back.
function addNested() {
  const { ref: _, ...table } = route.query;
  const level = levelQuery(docId.value);
  return router.push({
    path: `${CONTENT}/collections/${props.name}/new`,
    query: back?.value ? { ...table, ...level } : level,
  });
}
// Scheduling needs a saved document and the `update` rule.
const schedulable = computed(
  () => !!collection.value?.schedule && drafts.value && editable.value && !isNew.value,
);
const schedules = useSchedules(
  () => (schedulable.value ? { kind: "collection", name: props.name, id: docId.value } : undefined),
  () => tr.active.value,
);
const scheduling = ref(false);
const form = useTemplateRef<InstanceType<typeof DocForm>>("form");
// A reference pane stays while `?ref=` lists its document, the main pane while the route names it.
useUnsavedGuard(
  (to) => {
    if (props.closable)
      return String(to.query.ref ?? "")
        .split(",")
        .includes(`${props.name}:${docId.value}`);
    return to.params.name === props.name && to.params.id === docId.value;
  },
  () => form.value?.leave(),
);
const formId = `doc-${props.name}-${props.id}`;
const error = ref("");

const { locale, locales, defaultLocale, flush } = useLocale();
// The languages of a localized collection. A new document has no languages to compare until its first save.
const tr = useTranslations(
  () => collection.value,
  () => (isNew.value ? null : { collection: props.name, id: docId.value }),
  () => doc.value,
);
const languages = computed(() =>
  tr.localized.value && tr.loaded.value ? tr.status.value : undefined,
);

// Joins are read-only. One request resolves all of them. A join the user MAY NOT read is left out.
const joins = computed(() =>
  Object.entries(collection.value?.fields ?? {}).flatMap(([key, f]) =>
    f.type === "join" && can(f, "read") ? [{ key, field: f }] : [],
  ),
);
const joined = ref<Record<string, Record<string, any>[]>>({});
const joinFailure = ref("");
const label = (collection: string, d: Record<string, any>) => {
  const c = schema.value.collections?.[collection];
  return String((c && d[titleField(c)]) || d.id);
};

const title = () =>
  isNew.value
    ? t("documents.newTitle", { type: text(collection.value?.label) ?? props.name })
    : String(
        (collection.value &&
          (doc.value?.[titleField(collection.value)] ||
            tr.defaults.value?.[titleField(collection.value)])) ||
          (doc.value || failure.value ? t("documents.untitled") : t("common.loading")),
      );

if (!props.closable) useHead({ title });

const previewUrl = () => client.previewUrl(props.name, doc.value ?? {}, tr.write());

function show(d: Record<string, unknown>) {
  doc.value = d;
  initial.value = d;
}

// Loads the document in the active language. A later load wins, so a quick language switch shows the last one.
// An error shows in place of the document. With a document on show, it goes to the caller.
let loads = 0;
async function load() {
  const at = ++loads;
  failure.value = "";
  if (isNew.value) {
    doc.value = {};
    initial.value = startParent();
    return;
  }

  const id = docId.value;
  try {
    const d = await withListedParent(
      await client.findById(props.name, id, { populate: false, ...tr.read() }),
    );
    if (at !== loads) return;
    show(d);
  } catch (e) {
    if (at !== loads) return;
    if (doc.value) throw e;
    failure.value = (e as Error).message;
    return;
  }

  tr.refresh();
  void nested.refresh([id]);

  if (joins.value.length) {
    const populate = Object.fromEntries(joins.value.map((j) => [j.key, true]));
    client.findById(props.name, id, { populate, ...tr.read() }).then(
      (j) => {
        if (at !== loads) return;
        joined.value = j;
        joinFailure.value = "";
      },
      (e) => {
        if (at === loads) joinFailure.value = (e as Error).message;
      },
    );
  }
}
load();

// A document without a version in the active language has no parent there. The form starts with the parent the list
// shows it under, so its first save stays in that level.
async function withListedParent(d: Record<string, unknown>) {
  const key = collection.value?.nested?.parent;
  if (!key || listLocale.isTranslated(d) || d[key]) return d;
  const listed = await client.findById(props.name, d.id as string, {
    populate: false,
    ...listLocale.localeOptions.value,
  });
  return { ...d, [key]: parentIdOf(listed[key]) ?? null };
}

// The parent of the open document as the list sees it: an untranslated document has its default language's.
// `undefined` while unknown.
const openParent = computed(() => {
  const key = collection.value?.nested?.parent;
  if (!key || isNew.value || !doc.value) return undefined;
  const source = listLocale.isTranslated(doc.value) ? doc.value : tr.defaults.value;
  return source ? parentIdOf(source[key]) : undefined;
});
// A document goes where its parent is first: the notice says what is missing, and saving or publishing waits for it.
const parentId = computed(() =>
  isNew.value ? (startParent()[collection.value?.nested?.parent ?? ""] ?? null) : openParent.value,
);
// The documents above this one, for the breadcrumb and for a collection with a limit of levels.
const chain = useLevelChain(
  props.name,
  () => collection.value,
  () =>
    crumbs.value || collection.value?.nested?.maxDepth ? (parentId.value ?? undefined) : undefined,
  () => listLocale.localeOptions.value,
);
const above = computed(() => (chain.loading.value || chain.missing.value ? [] : chain.steps.value));
const parentCrumbs = computed(() =>
  above.value.map(({ id, title }) => ({
    id,
    title: title || t("documents.untitled"),
    to: parentRoute(id),
  })),
);
const holdsNested = computed(
  () => !chain.loading.value && canNest(collection.value?.nested, above.value.length + 1),
);
const gate = useParentGate(props.name, () => ({
  parent: parentId.value,
  first: isNew.value || (!!doc.value && !listLocale.isTranslated(doc.value)),
  live: !!doc.value?.publishedAt,
}));
// A document above this one replaces it and the panes next to it. In the pane view, the level inside it stays open.
function parentRoute(id: string) {
  const at = `collections/${props.name}/${id}`;
  if (props.previewing) return { path: `/presentation/${at}` };
  // `ref` holds the panes next to this document.
  const { ref: _, parent: __, ...table } = router.currentRoute.value.query;
  return { path: `${CONTENT}/${at}`, query: back?.value ? table : levelQuery(id) };
}
const openParentDoc = () => parentId.value && router.push(parentRoute(parentId.value));
// The Nesting entries of the document's menu.
const nesting = computed(() => {
  if (!collection.value?.nested || !doc.value) return undefined;
  return {
    parent: parentId.value ? t("nested.parent.open") : undefined,
    view: hasNestedItems.value ? nestedLabels.view() : undefined,
    add:
      !isNew.value && holdsNested.value && can(collection.value, "create")
        ? nestedLabels.add()
        : undefined,
  };
});
const waits = computed(() => (doc.value && !readOnly.value ? gate.blocked.value : undefined));
// The panes follow the open document and whether it has nested ones, also when the route changes, as when a new document gets its id
// on its first save. A new parent while the document stays open is a move, and so is the level a new document lands
// in.
let fresh = props.id === "new";
watch(
  [
    openParent,
    () => nested.counts.value[docId.value],
    () => route.params.id,
    () => route.query.parent,
  ],
  async ([parent, count], [before]) => {
    if (parent === undefined) return;
    // A move from a list has its own toast.
    const moved = !held.value && (fresh || (before !== undefined && before !== parent));
    if ((await levelFollow(docId.value, parent, count, moved)) !== undefined) fresh = false;
  },
);

// While a list writes this document, the form saves its edits first and is inert, then it shows what is stored.
const held = ref(0);
registerOpenDoc({
  name: props.name,
  id: () => docId.value,
  hold: async () => {
    held.value++;
    return (await form.value?.flush()) ?? true;
  },
  release: async (changed) => {
    try {
      if (changed) await load();
      // The panes follow the new parent before the hold ends, so the list's toast stays the only one.
      await nextTick();
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      held.value--;
    }
  },
});

// The form unmounts meanwhile, so no edit lands in the wrong language. The history is per language, so it closes.
watch(tr.active, () => {
  doc.value = null;
  history.value = false;
  load();
});

// The history replaces the form. Pending edits save first, so a restore cannot be overwritten by them.
const history = ref(false);
async function openHistory() {
  await flush();
  history.value = true;
}

async function restoreVersion(version: string) {
  await client.restoreVersion(props.name, docId.value, version);
  history.value = false;
  await load();
  reload();
  emit("saved", doc.value ?? undefined);
}

// A write sends the `updatedAt` it builds on, so a newer save of someone else answers 409.
const saveOptions = () => ({
  ...tr.write(),
  updatedAt: doc.value?.updatedAt as string | undefined,
});

async function save(data: Data<Fields>) {
  if (isNew.value) {
    const created = await client.create(props.name, data, tr.write());

    reload();
    emit("saved", created);
    await router.replace(docPath(created.id));
  } else {
    show(await client.update(props.name, docId.value, data, saveOptions()));
    reload();
    emit("saved", doc.value ?? undefined);
  }
}

async function saveDraft(data: Data<Fields>) {
  const first = isNew.value || (languages.value?.active ?? "") === "missing";

  if (isNew.value) {
    doc.value = await client.createDraft(props.name, data, tr.write());
    docId.value = doc.value.id as string;

    // The save MAY resolve after the user left, e.g. through the flush on blur or unmount. Then the route stays.
    const { params } = router.currentRoute.value;
    if (params.name === props.name && params.id === "new") {
      keepPane(docId.value);
      await router.replace(docPath(docId.value));
    }
  } else doc.value = await client.updateDraft(props.name, docId.value, data, saveOptions());

  // The first save of a language creates its row.
  if (first) tr.refresh();
  reload();
  emit("saved", doc.value ?? undefined);
}

async function publish() {
  show(await client.publish(props.name, docId.value, saveOptions()));
  try {
    await schedules.cancelPublish();
  } finally {
    tr.refresh();
    reload();
    emit("saved", doc.value ?? undefined);
  }
}

function publishNow() {
  scheduling.value = false;
  form.value?.publish();
}

// Nested documents keep their parent: core refuses to unpublish it or to remove its version while they need it. The
// question names how many, and a yes opens their level. The refusal counts as answered either way.
async function withNested<T>(kind: "published" | "version", action: () => Promise<T>) {
  try {
    return await action();
  } catch (e) {
    if (!(e instanceof CmsError) || e.status !== 409 || e.body?.code !== "NESTED") throw e;

    const count = e.body.references.length;
    if (await askConfirm(nestedLabels.view(), t(`nested.needed.${kind}`, { count }, count)))
      viewNested();
    throw new DeletionCancelled();
  }
}

async function unpublish() {
  show(
    await withNested("published", () => client.unpublish(props.name, docId.value, saveOptions())),
  );
  tr.refresh();
  reload();
  emit("saved", doc.value ?? undefined);
}

// A document that was never published is deleted.
async function discard() {
  const kept = await withNested("version", () =>
    withLinkedDeletion((options) =>
      client.discard(props.name, docId.value, { ...tr.write(), ...options }),
    ),
  );

  reload();

  if (kept) {
    show(kept);
    tr.refresh();
    emit("saved", doc.value ?? undefined);
  } else {
    emit("saved");
    emit("deleted");
  }
}

// A language action saves the pending edit first, so no autosave lands after it.
// `action` returns `true` when it deleted the document.
async function translate(action: () => Promise<boolean | void>) {
  error.value = "";

  try {
    await flush();
    const gone = await action();
    reload();
    if (gone) {
      emit("saved");
      emit("deleted");
    } else emit("saved", doc.value ?? undefined);
  } catch (e) {
    if (e instanceof DeletionCancelled) return;

    error.value = (e as Error).message;
  }
}

// Saves the pending edit first, so the copy has it.
async function duplicate() {
  error.value = "";
  try {
    await flush();
    const created = await client.duplicate(props.name, docId.value);
    reload();
    await router.push(docPath(created.id));
  } catch (e) {
    error.value = (e as Error).message;
  }
}

const copy = (from: string, to: string) =>
  translate(async () => {
    await tr.copy(from, to);
    if (to === tr.active.value) await load();
    else await tr.refresh();
  });

const removeLocale = (l: string) =>
  translate(async () => {
    await withNested("version", () => tr.remove(l));
    // The active language is gone: the switch loads the default one.
    locale.value = defaultLocale.value;
  });

const setStructure = (sync: SyncChoice) =>
  translate(async () => {
    await tr.setStructure(sync);
    await load();
  });

const discardAll = () =>
  translate(async () => {
    const gone = (await withNested("version", tr.discardAll)) === null;
    if (!gone) await load();
    return gone;
  });

async function remove() {
  if (!confirm(t("documents.deleteConfirm"))) return;

  error.value = "";

  try {
    await withLinkedDeletion((options) => client.delete(props.name, docId.value, options));
  } catch (e) {
    if (e instanceof DeletionCancelled) return;

    error.value = (e as Error).message;
    return;
  }

  reload();
  emit("deleted");
}
</script>

<template>
  <Pane
    v-if="collection"
    :title="title()"
    :min="min"
    :max="max"
    :grow="grow"
    :width="width"
    :handle="handle"
    :collapsible="false"
  >
    <template #title>
      <DocCrumbs
        v-if="crumbs"
        :to="crumbs"
        :collection="text(collection.label) ?? name"
        :parents="parentCrumbs"
        :title="isNew ? t('documents.new') : title()"
      />
      <div :class="['min-w-0', crumbs ? 'ml-2 flex-auto' : 'flex-1']">
        <h2 :class="drafts || crumbs ? 'sr-only' : 'truncate text-sm font-medium'">
          {{ title() }}
        </h2>
        <StatusBadges
          v-if="doc && drafts"
          :doc="doc"
          :languages="languages"
          :scheduled="schedules.jobs.value"
        />
        <Skeleton v-else-if="drafts && !failure" class="h-4 w-20" />
      </div>
    </template>
    <template #actions="{ stacked }">
      <PaneActionsSeparator v-if="languages" />
      <PreviewButtons
        v-if="collection.preview && !previewing && !isNew"
        :editor="`/presentation/collections/${name}/${docId}`"
        :url="previewUrl"
      />
      <DocActions
        :history="!isNew && editable && !history"
        :duplicate="!isNew && !history && can(collection, 'create')"
        :nesting="nesting"
        :languages="readOnly ? undefined : languages"
        :locale="tr.active.value"
        :default-locale="defaultLocale"
        @history="openHistory"
        @duplicate="duplicate"
        @open-parent="openParentDoc"
        @view-nested="viewNested"
        @add-nested="addNested"
        @copy="copy"
        @remove="removeLocale"
        @discard-all="discardAll"
        :structure="readOnly ? undefined : tr.structure.value"
        :dry-run="(sync) => tr.setStructure(sync, true) as never"
        @structure="setStructure"
      />
      <PaneActionsSeparator v-if="!stacked" />
      <PaneExpandButton />
      <slot name="actions" :stacked="stacked" />
      <Button
        v-if="closable"
        variant="ghost"
        size="icon-sm"
        :aria-label="t('common.close')"
        @click="emit('close')"
      >
        <Icon name="x" />
      </Button>
    </template>
    <VersionHistory
      v-if="doc && history"
      :fields="collection.fields"
      :layout="collection"
      :list="() => client.versions(name, docId, tr.write())"
      :get="(v) => client.version(name, docId, v)"
      :restore="restoreVersion"
      :drafts="drafts"
      :can-restore="!readOnly && !schedules.publishJob.value"
      @close="history = false"
    />
    <div v-else-if="doc" class="flex min-h-full flex-col">
      <header
        class="mx-auto w-full max-w-2xl px-6 pt-10 pb-8 group-data-[expanded=true]/pane:max-w-none sm:px-8"
      >
        <p class="text-muted-foreground text-xs">{{ text(collection.label) ?? name }}</p>
        <h1 class="mt-2 text-3xl font-semibold tracking-tight">{{ title() }}</h1>
        <LockNotice
          v-if="lock.holder.value"
          :holder="lock.holder.value"
          :lost="lock.lost.value"
          @takeover="lock.takeOver"
        />
        <ScheduledNotice
          v-else-if="schedules.publishJob.value"
          :job="schedules.publishJob.value"
          @open="scheduling = true"
        />
        <p v-else-if="readOnly" class="text-muted-foreground mt-2 text-sm">
          {{ t(editable ? "documents.readOnly" : "documents.noEdit") }}
        </p>
        <p v-if="collection.description" class="text-muted-foreground mt-2 text-sm">
          {{ text(collection.description) }}
        </p>
        <ParentNotice
          v-if="waits"
          :blocked="waits"
          :title="gate.title.value"
          :locale="tr.active.value"
          @open="openParentDoc"
        />
        <NestedItemsNotice
          v-if="hasNestedItems"
          :count="nestedCount"
          :view="nestedLabels.view()"
          @view="viewNested"
        />
        <template v-if="!isNew">
          <section v-for="j in joins" :key="j.key" class="mt-4">
            <h2 class="text-muted-foreground mb-1 text-xs">{{ text(j.field.label) ?? j.key }}</h2>
            <ul class="divide-border border-border divide-y rounded-md border">
              <li v-for="d in joined[j.key] ?? []" :key="d.id">
                <Button
                  type="button"
                  variant="ghost"
                  class="h-auto w-full justify-between rounded-none px-3 py-2 font-normal"
                  :data-testid="`join-${j.key}-${d.id}`"
                  @click="open?.(j.field.collection, d.id)"
                >
                  {{ label(j.field.collection, d) }}
                  <Icon name="arrow-up-right" class="text-muted-foreground" />
                </Button>
              </li>
              <li v-if="!joined[j.key]?.length" class="text-muted-foreground px-3 py-2 text-sm">
                {{ joinFailure || t("documents.nothingLinked") }}
              </li>
            </ul>
          </section>
        </template>
      </header>
      <DocForm
        :id="formId"
        ref="form"
        class="flex-1 inert:opacity-60"
        :fields="collection.fields"
        :layout="collection"
        :initial="initial"
        :doc="doc"
        :inert="readOnly || held > 0"
        v-bind="drafts ? { saveDraft, publish, unpublish, discard } : { save }"
        :schedulable="schedulable"
        :scheduled-at="schedules.publishJob.value?.runAt"
        :locked="waits === 'save'"
        :publish-blocked="
          waits && t(waits === 'save' ? 'nested.parent.saveFirst' : 'nested.parent.publishFirst')
        "
        :is-new="props.id === 'new'"
        :localized="tr.localized.value"
        :defaults="tr.defaults.value"
        :missing="languages?.active === 'missing'"
        :reload="load"
        @change="emit('change', $event)"
        @schedule="scheduling = true"
      >
        <WithTooltip
          v-if="!isNew && can(collection, 'delete', doc) && nestedCount"
          :label="t('nested.hasNested')"
        >
          <!-- A disabled button gets no pointer events, so the wrapper shows the reason. -->
          <span tabindex="0" data-testid="doc-delete-blocked">
            <Button type="button" variant="ghost" size="sm" disabled>
              {{ t("common.delete") }}
            </Button>
          </span>
        </WithTooltip>
        <Button
          v-else-if="!isNew && can(collection, 'delete', doc)"
          type="button"
          variant="ghost"
          size="sm"
          data-testid="doc-delete"
          @click="remove"
        >
          {{ t("common.delete") }}
        </Button>
        <span v-if="error" class="text-destructive text-sm" role="alert">{{ error }}</span>
      </DocForm>
      <ScheduleDialog
        v-if="schedulable"
        v-model:open="scheduling"
        :schedules="schedules"
        :locales="tr.localized.value ? locales : undefined"
        :active-locale="tr.active.value"
        :publishable="tr.publishable.value"
        @changed="(reload(), $event && load())"
        @publish="publishNow"
      />
    </div>
    <div
      v-else-if="failure"
      role="alert"
      class="flex flex-col items-start gap-3 px-6 pt-10 text-sm sm:px-8"
      data-testid="doc-failure"
    >
      <p class="text-destructive">{{ failure }}</p>
      <Button type="button" variant="outline" size="sm" data-testid="doc-retry" @click="load">
        {{ t("common.retry") }}
      </Button>
    </div>
    <DocSkeleton v-else />
  </Pane>
</template>
