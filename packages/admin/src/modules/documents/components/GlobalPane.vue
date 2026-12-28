<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, provide, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { text } from "@/shared/i18n";
import { client, schema } from "@/shared/api";
import { can } from "@/shared/access";
import { ownerKey } from "@/modules/documents/context";
import { globalApi } from "@/modules/documents/entry-api";
import DocForm from "@/modules/documents/components/DocForm.vue";
import DocActions from "@/modules/documents/components/DocActions.vue";
import EntryHeader from "@/modules/documents/components/EntryHeader.vue";
import VersionHistory from "@/modules/documents/components/VersionHistory.vue";
import StatusBadges from "@/modules/documents/components/StatusBadges.vue";
import ScheduleDialog from "@/modules/documents/components/ScheduleDialog.vue";
import { useEntryEditor } from "@/modules/documents/composables/useEntryEditor";
import { useUnsavedGuard } from "@/modules/documents/composables/useUnsavedGuard";
import PreviewButtons from "@/modules/documents/components/PreviewButtons.vue";
import PaneActionsSeparator from "@/shared/components/pane/PaneActionsSeparator.vue";
import { Pane } from "@/shared/components/pane";
import { Button } from "@/shared/components/ui/button";

// `previewing`: the pane sits next to the preview, so it shows no preview button.
const props = withDefaults(
  defineProps<{
    name: string;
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
const emit = defineEmits<{ saved: []; change: [data: Record<string, unknown>] }>();
const { t } = useI18n();
const global = computed(() => schema.value.globals?.[props.name]);
provide(
  ownerKey,
  computed(() => ({ global: props.name })),
);

const api = globalApi(props.name);
const written = () => emit("saved");
const editor = useEntryEditor({
  entry: () => global.value,
  name: props.name,
  api,
  editable: () => can(global.value, "update"),
  // A global that was never saved has no draft to publish yet.
  scheduleTarget: (doc) => (doc?.updatedAt ? { kind: "global", name: props.name } : undefined),
  written,
});
const { doc, initial, failure, error, drafts, editable, readOnly, lock, tr, languages } = editor;
const { schedules, schedulable, scheduling, history, load, show, saveOptions } = editor;

const form = useTemplateRef<InstanceType<typeof DocForm>>("form");
useUnsavedGuard(
  (to) => to.params.name === props.name,
  () => form.value?.leave(),
);

useHead({ title: () => text(global.value?.label) ?? props.name });

const previewUrl = () => client.previewGlobalUrl(props.name, doc.value ?? {}, tr.write());

load();

// The languages are read again before the schedule goes, so a schedule that stays leaves them current.
async function publish() {
  show(await api.publish(saveOptions()));
  written();
  tr.refresh();
  await schedules.cancelPublish();
}

function publishNow() {
  scheduling.value = false;
  form.value?.publish();
}
</script>

<template>
  <Pane
    v-if="global"
    :title="text(global.label) ?? name"
    :min="min"
    :max="max"
    :grow="grow"
    :width="width"
    :handle="handle"
    :storage-key="storageKey"
    :collapsible="false"
  >
    <template #title>
      <div class="min-w-0 flex-1">
        <h2 :class="drafts ? 'sr-only' : 'truncate text-sm font-medium'">
          {{ text(global.label) ?? name }}
        </h2>
        <StatusBadges
          v-if="doc && drafts"
          :doc="doc"
          :languages="languages"
          :scheduled="schedules.jobs.value"
        />
      </div>
    </template>
    <template #actions>
      <PaneActionsSeparator v-if="languages" />
      <PreviewButtons
        v-if="global.preview && !previewing"
        :editor="`/presentation/globals/${name}`"
        :url="previewUrl"
      />
      <DocActions
        :history="editable && !history"
        :languages="readOnly ? undefined : languages"
        :locale="tr.active.value"
        :default-locale="editor.defaultLocale.value"
        @history="editor.openHistory"
        @copy="editor.copy"
        @remove="editor.removeLocale"
        @discard-all="editor.discardAll"
        :structure="readOnly ? undefined : tr.structure.value"
        :dry-run="(sync) => tr.setStructure(sync, true) as never"
        @structure="editor.setStructure"
      />
      <PaneActionsSeparator />
      <slot name="actions" />
    </template>
    <VersionHistory
      v-if="doc && history"
      :fields="global.fields"
      :layout="global"
      :list="() => api.versions(tr.write())"
      :get="api.version"
      :restore="editor.restoreVersion"
      :drafts="drafts"
      :can-restore="!readOnly && !schedules.publishJob.value"
      @close="history = false"
    />
    <div v-else-if="doc" class="flex min-h-full flex-col">
      <EntryHeader
        :label="t('documents.global')"
        :title="text(global.label) ?? name"
        :description="text(global.description)"
        :holder="lock.holder.value"
        :lost="lock.lost.value"
        :publish-job="schedules.publishJob.value"
        :read-only="readOnly"
        :editable="editable"
        @takeover="lock.takeOver"
        @schedule="scheduling = true"
      >
        <template #error>
          <p v-if="error" class="text-destructive mt-2 text-sm" role="alert">{{ error }}</p>
        </template>
      </EntryHeader>
      <DocForm
        id="global-form"
        ref="form"
        class="flex-1 inert:opacity-60"
        :fields="global.fields"
        :layout="global"
        :initial="initial"
        :doc="doc"
        :inert="readOnly"
        global
        :is-new="!doc.updatedAt"
        :localized="tr.localized.value"
        :defaults="tr.defaults.value"
        :missing="languages?.active === 'missing'"
        v-bind="
          drafts
            ? {
                saveDraft: editor.saveDraft,
                publish,
                unpublish: editor.unpublish,
                discard: editor.discard,
              }
            : { save: editor.save }
        "
        :schedulable="schedulable"
        :scheduled-at="schedules.publishJob.value?.runAt"
        :reload="load"
        @change="emit('change', $event)"
        @schedule="scheduling = true"
      />
      <ScheduleDialog
        v-if="schedulable"
        v-model:open="scheduling"
        :schedules="schedules"
        :locales="tr.localized.value ? editor.locales.value : undefined"
        :active-locale="tr.active.value"
        :publishable="tr.publishable.value"
        @changed="$event && load()"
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
  </Pane>
</template>
