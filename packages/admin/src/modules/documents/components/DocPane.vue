<script setup lang="ts">
import { withLinkedDeletion, DeletionCancelled } from "@/shared/linked-deletion";
import PaneExpandButton from "@/shared/components/pane/PaneExpandButton.vue";
import { documentPath } from "@/shared/options";
import { useHead } from "@unhead/vue";
import { computed, inject, nextTick, provide, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { text } from "@/shared/i18n";
import { useRouter } from "vue-router";
import { client, schema, type Data, type Fields, errorMessage } from "@/shared/api";
import { can } from "@/shared/access";
import { type Doc, documentTitle } from "@/modules/documents/fields/fields";
import {
  keepPaneKey,
  openRefKey,
  ownerKey,
  reloadKey,
  tableBackKey,
} from "@/modules/documents/context";
import { documentApi, type EntryApi } from "@/modules/documents/entry-api";
import DocCrumbs from "@/modules/documents/components/DocCrumbs.vue";
import DocForm from "@/modules/documents/components/DocForm.vue";
import DocJoins from "@/modules/documents/components/DocJoins.vue";
import DocSkeleton from "@/modules/documents/components/DocSkeleton.vue";
import DocActions from "@/modules/documents/components/DocActions.vue";
import EntryHeader from "@/modules/documents/components/EntryHeader.vue";
import VersionHistory from "@/modules/documents/components/VersionHistory.vue";
import StatusBadges from "@/modules/documents/components/StatusBadges.vue";
import NestedItemsNotice from "@/modules/documents/components/NestedItemsNotice.vue";
import ParentNotice from "@/modules/documents/components/ParentNotice.vue";
import ScheduleDialog from "@/modules/documents/components/ScheduleDialog.vue";
import PreviewButtons from "@/modules/documents/components/PreviewButtons.vue";
import { useEntryEditor } from "@/modules/documents/composables/useEntryEditor";
import { registerOpenDoc } from "@/modules/documents/composables/useOpenDocs";
import { useUnsavedGuard } from "@/modules/documents/composables/useUnsavedGuard";
import { useDocNesting } from "@/modules/documents/levels/composables/useDocNesting";
import { parentsChanged } from "@/modules/documents/levels/composables/useParentGate";
import { levelOf, levelQuery } from "@/modules/documents/levels/nested";
import { Pane } from "@/shared/components/pane";
import { usePendingEdits } from "@/shared/composables/usePendingEdits";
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
    storageKey?: string;
  }>(),
  { min: 448, grow: true, width: undefined, handle: "right", storageKey: undefined },
);
// `saved`: after every save, draft save, publish and discard.
const emit = defineEmits<{
  close: [];
  deleted: [];
  saved: [doc?: Record<string, unknown>];
  change: [data: Record<string, unknown>];
}>();
const { t } = useI18n();
const router = useRouter();
const { flush } = usePendingEdits();

const reloadList = inject(reloadKey, () => {});
function reload() {
  parentsChanged();
  reloadList();
}
// MUST run after every write of this pane. `gone`: the write deleted the document.
function written(gone = false) {
  reload();
  if (!gone) return emit("saved", doc.value ?? undefined);

  emit("saved");
  emit("deleted");
}
const keepPane = inject(keepPaneKey, () => {});
const back = inject(tableBackKey, undefined);
// The table keeps its sort and filters in the query, so a path to a document of the same collection carries it. The pane
// list of a nested collection keeps its level there.
// In the table, `parent` only starts a new document, so the document's own path leaves it out.
const docPath = (id: string) => {
  const { parent: _, ...table } = router.currentRoute.value.query;
  return {
    path: documentPath(props.name, id),
    query: back?.value ? table : levelQuery(levelOf(router.currentRoute.value.query)),
  };
};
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

// Core refuses to unpublish a document or to remove its version while nested documents need it.
const documents = documentApi(props.name, () => docId.value);
const api: EntryApi = {
  ...documents,
  unpublish: (options) => nesting.withNested("published", () => documents.unpublish(options)),
  removeLocale: (locale) => nesting.withNested("version", () => documents.removeLocale(locale)),
  discard: (options) => nesting.withNested("version", () => documents.discard(options)),
};
const editor = useEntryEditor({
  entry: () => collection.value,
  name: props.name,
  api,
  editable: (doc) => can(collection.value, isNew.value ? "create" : "update", doc ?? undefined),
  scheduleTarget: () =>
    isNew.value ? undefined : { kind: "collection", name: props.name, id: docId.value },
  written,
  isNew: () => isNew.value,
  blank: () => nesting.startParent(),
  prepare: (d) => nesting.withListedParent(d),
  loaded(stale) {
    nesting.refreshCount();
    loadJoins(stale);
  },
});
const { doc, initial, failure, error, drafts, editable, readOnly, lock, tr, languages } = editor;
const { schedules, schedulable, scheduling, history, load, show, saveOptions } = editor;

// While a list writes this document, the form saves its edits first and is inert, then it shows what is stored.
const held = ref(0);
const nesting = useDocNesting(props, { id: docId, doc, defaults: tr.defaults, readOnly, held });
const { crumbs, parentCrumbs, waits, hasNestedItems, nestedCount } = nesting;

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

// Joins are read-only. A join the user MAY NOT read is left out.
const joins = computed(() =>
  Object.entries(collection.value?.fields ?? {}).flatMap(([key, f]) =>
    f.type === "join" && can(f, "read") ? [{ key, field: f }] : [],
  ),
);
const joined = ref<Record<string, Doc[]>>({});
const joinFailure = ref("");
// One request resolves all joins. It runs with a load, so a save does not read them again.
function loadJoins(stale: () => boolean) {
  if (!joins.value.length) return;

  const populate = Object.fromEntries(joins.value.map((j) => [j.key, true]));
  client.findById(props.name, docId.value, { populate, ...tr.read() }).then(
    (j) => {
      if (stale()) return;
      joined.value = j;
      joinFailure.value = "";
    },
    (e) => {
      if (!stale()) joinFailure.value = errorMessage(e);
    },
  );
}

const title = () =>
  isNew.value
    ? t("documents.newTitle", { type: text(collection.value?.label) ?? props.name })
    : (collection.value &&
        (documentTitle(doc.value, collection.value) ||
          documentTitle(tr.defaults.value, collection.value))) ||
      (doc.value || failure.value ? t("documents.untitled") : t("common.loading"));

if (!props.closable) useHead({ title });

const previewUrl = () => client.previewUrl(props.name, doc.value ?? {}, tr.write());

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
      error.value = errorMessage(e);
    } finally {
      held.value--;
    }
  },
});

load();

async function save(data: Data<Fields>) {
  if (!isNew.value) return editor.save(data);

  const created = await client.create(props.name, data, tr.write());
  reload();
  emit("saved", created);
  await router.replace(docPath(created.id));
}

async function saveDraft(data: Data<Fields>) {
  if (!isNew.value) return editor.saveDraft(data);

  doc.value = await client.createDraft(props.name, data, tr.write());
  docId.value = doc.value.id as string;

  // The save MAY resolve after the user left, e.g. through the flush on blur or unmount. Then the route stays.
  const { params } = router.currentRoute.value;
  if (params.name === props.name && params.id === "new") {
    keepPane(docId.value);
    await router.replace(docPath(docId.value));
  }

  // The first save creates the row of its language.
  tr.refresh();
  written();
}

// The list reloads after the schedule is gone, so it shows none for the document.
async function publish() {
  show(await api.publish(saveOptions()));
  try {
    await schedules.cancelPublish();
  } finally {
    tr.refresh();
    written();
  }
}

function publishNow() {
  scheduling.value = false;
  form.value?.publish();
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
    error.value = errorMessage(e);
  }
}

async function remove() {
  if (!confirm(t("documents.deleteConfirm"))) return;

  error.value = "";

  try {
    await withLinkedDeletion((options) => client.delete(props.name, docId.value, options));
  } catch (e) {
    if (e instanceof DeletionCancelled) return;

    error.value = errorMessage(e);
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
    :storage-key="storageKey"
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
        :nesting="nesting.menu.value"
        :languages="readOnly ? undefined : languages"
        :locale="tr.active.value"
        :default-locale="editor.defaultLocale.value"
        @history="editor.openHistory"
        @duplicate="duplicate"
        @open-parent="nesting.openParentDoc"
        @view-nested="nesting.viewNested"
        @add-nested="nesting.addNested"
        @copy="editor.copy"
        @remove="editor.removeLocale"
        @discard-all="editor.discardAll"
        :structure="readOnly ? undefined : tr.structure.value"
        :dry-run="(sync) => tr.setStructure(sync, true) as never"
        @structure="editor.setStructure"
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
      :list="() => api.versions(tr.write())"
      :get="api.version"
      :restore="editor.restoreVersion"
      :drafts="drafts"
      :can-restore="!readOnly && !schedules.publishJob.value"
      @close="history = false"
    />
    <div v-else-if="doc" class="flex min-h-full flex-col">
      <EntryHeader
        :label="text(collection.label) ?? name"
        :title="title()"
        :description="text(collection.description)"
        :holder="lock.holder.value"
        :lost="lock.lost.value"
        :publish-job="schedules.publishJob.value"
        :read-only="readOnly"
        :editable="editable"
        @takeover="lock.takeOver"
        @schedule="scheduling = true"
      >
        <ParentNotice
          v-if="waits"
          :blocked="waits"
          :title="nesting.parentTitle.value"
          :locale="tr.active.value"
          @open="nesting.openParentDoc"
        />
        <NestedItemsNotice
          v-if="hasNestedItems"
          :count="nestedCount"
          :view="nesting.viewLabel()"
          @view="nesting.viewNested"
        />
        <DocJoins
          v-if="!isNew"
          :joins="joins"
          :joined="joined"
          :failure="joinFailure"
          @open="(to, id) => open?.(to, id)"
        />
      </EntryHeader>
      <DocForm
        :id="formId"
        ref="form"
        class="flex-1 inert:opacity-60"
        :fields="collection.fields"
        :layout="collection"
        :initial="initial"
        :doc="doc"
        :inert="readOnly || held > 0"
        v-bind="
          drafts
            ? { saveDraft, publish, unpublish: editor.unpublish, discard: editor.discard }
            : { save }
        "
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
        :locales="tr.localized.value ? editor.locales.value : undefined"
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
