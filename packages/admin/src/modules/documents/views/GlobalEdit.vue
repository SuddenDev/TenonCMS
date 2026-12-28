<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, provide, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { text } from "@/shared/i18n";
import { useRoute } from "vue-router";
import { client, schema, type Data, type Fields, errorMessage } from "@/shared/api";
import { can } from "@/shared/access";
import { ownerKey } from "@/modules/documents/context";
import DocForm from "@/modules/documents/components/DocForm.vue";
import DocActions from "@/modules/documents/components/DocActions.vue";
import VersionHistory from "@/modules/documents/components/VersionHistory.vue";
import StatusBadges from "@/modules/documents/components/StatusBadges.vue";
import { useTranslations } from "@/modules/documents/composables/useTranslations";
import type { SyncChoice } from "@core/content/writes/sync-structure";
import { useLock } from "@/modules/documents/composables/useLock";
import LockNotice from "@/modules/documents/components/LockNotice.vue";
import ScheduledNotice from "@/modules/documents/components/ScheduledNotice.vue";
import ScheduleDialog from "@/modules/documents/components/ScheduleDialog.vue";
import { useSchedules } from "@/modules/documents/composables/useSchedules";
import { useUnsavedGuard } from "@/modules/documents/composables/useUnsavedGuard";
import PreviewButtons from "@/modules/documents/components/PreviewButtons.vue";
import PaneActionsSeparator from "@/shared/components/pane/PaneActionsSeparator.vue";
import { Pane } from "@/shared/components/pane";
import { useLocale } from "@/shared/composables/useLocale";
import { usePerspective } from "@/shared/composables/usePerspective";
import { Button } from "@/shared/components/ui/button";

// `previewing`: the pane sits next to the preview, so it shows no preview button.
withDefaults(
  defineProps<{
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
const emit = defineEmits<{ saved: []; change: [data: Record<string, unknown>] }>();
const { t } = useI18n();
const name = useRoute().params.name as string;
const global = computed(() => schema.value.globals?.[name]);
provide(
  ownerKey,
  computed(() => ({ global: name })),
);
const drafts = computed(() => global.value?.drafts !== false);
// The Published view shows the live version. An edit there would replace the pending draft, so the form is inert.
// It is inert, too, when the user MAY NOT change the global.
const editable = computed(() => can(global.value, "update"));
const published = computed(() => drafts.value && usePerspective().perspective === "published");
// One editor at a time: the form is inert while someone else holds the lock.
const lock = useLock({
  claim: (takeover) => client.lockGlobal(name, { takeover }),
  release: () => client.unlockGlobal(name),
  active: () => editable.value && !published.value,
  onRegain: () => load(),
});
const readOnly = computed(() => !editable.value || published.value || !!lock.holder.value);
// `doc` is the latest saved global. `data` is what the form shows; a draft save leaves it, so typing goes on.
const doc = ref<Record<string, unknown> | null>(null);
const data = ref<Record<string, unknown>>({});
// Why the global did not load. Without it and without `doc`, the global is loading.
const failure = ref("");
// A global that was never saved has no draft to publish yet.
const schedulable = computed(
  () => !!global.value?.schedule && drafts.value && editable.value && !!doc.value?.updatedAt,
);
const schedules = useSchedules(
  () => (schedulable.value ? { kind: "global", name } : undefined),
  () => tr.active.value,
);
const scheduling = ref(false);
const form = useTemplateRef<InstanceType<typeof DocForm>>("form");
useUnsavedGuard(
  (to) => to.params.name === name,
  () => form.value?.leave(),
);

useHead({ title: () => text(global.value?.label) ?? name });

const error = ref("");
const { locale, locales, defaultLocale, flush } = useLocale();
const tr = useTranslations(
  () => global.value,
  () => ({ global: name }),
  () => doc.value,
);
const languages = computed(() =>
  tr.localized.value && tr.loaded.value ? tr.status.value : undefined,
);
const previewUrl = () => client.previewGlobalUrl(name, doc.value ?? {}, tr.write());

function show(d: Record<string, unknown>) {
  doc.value = d;
  data.value = d;
  emit("saved");
}

// A later load wins, so a quick language switch shows the last one.
// An error shows in place of the global. With a global on show, it goes to the caller.
let loads = 0;
async function load() {
  const at = ++loads;
  failure.value = "";
  try {
    const d = await client.getGlobal(name, { populate: false, ...tr.read() });
    if (at !== loads) return;
    doc.value = data.value = d;
  } catch (e) {
    if (at !== loads) return;
    if (doc.value) throw e;
    failure.value = errorMessage(e);
    return;
  }

  tr.refresh();
}
load();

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
  await client.restoreGlobalVersion(name, version);
  history.value = false;
  await load();
  emit("saved");
}

// A write sends the `updatedAt` it builds on, so a newer save of someone else answers 409.
const saveOptions = () => ({
  ...tr.write(),
  updatedAt: doc.value?.updatedAt as string | undefined,
});

const save = async (body: Data<Fields>) => show(await client.setGlobal(name, body, saveOptions()));
const publish = async () => {
  show(await client.publishGlobal(name, saveOptions()));
  tr.refresh();
  await schedules.cancelPublish();
};
function publishNow() {
  scheduling.value = false;
  form.value?.publish();
}
const unpublish = async () => {
  show(await client.unpublishGlobal(name, saveOptions()));
  tr.refresh();
};
const discard = async () => {
  show(await client.discardGlobal(name, tr.write()));
  tr.refresh();
};

async function saveDraft(body: Data<Fields>) {
  // The first save of a language creates its row.
  const first = languages.value?.active === "missing";

  doc.value = await client.setGlobalDraft(name, body, saveOptions());
  if (first) tr.refresh();
  emit("saved");
}

// A language action saves the pending edit first, so no autosave lands after it.
async function translate(action: () => Promise<void>) {
  error.value = "";

  try {
    await flush();
    await action();
    emit("saved");
  } catch (e) {
    error.value = errorMessage(e);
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
    await tr.remove(l);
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
    await tr.discardAll();
    await load();
  });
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
        :default-locale="defaultLocale"
        @history="openHistory"
        @copy="copy"
        @remove="removeLocale"
        @discard-all="discardAll"
        :structure="readOnly ? undefined : tr.structure.value"
        :dry-run="(sync) => tr.setStructure(sync, true) as never"
        @structure="setStructure"
      />
      <PaneActionsSeparator />
      <slot name="actions" />
    </template>
    <VersionHistory
      v-if="doc && history"
      :fields="global.fields"
      :layout="global"
      :list="() => client.globalVersions(name, tr.write())"
      :get="(v) => client.globalVersion(name, v)"
      :restore="restoreVersion"
      :drafts="drafts"
      :can-restore="!readOnly && !schedules.publishJob.value"
      @close="history = false"
    />
    <div v-else-if="doc" class="flex min-h-full flex-col">
      <header
        class="mx-auto w-full max-w-2xl px-6 pt-10 pb-8 group-data-[expanded=true]/pane:max-w-none sm:px-8"
      >
        <p class="text-muted-foreground text-xs">{{ t("documents.global") }}</p>
        <h1 class="mt-2 text-3xl font-semibold tracking-tight">{{ text(global.label) ?? name }}</h1>
        <p v-if="error" class="text-destructive mt-2 text-sm" role="alert">{{ error }}</p>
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
        <p v-if="global.description" class="text-muted-foreground mt-2 text-sm">
          {{ text(global.description) }}
        </p>
      </header>
      <DocForm
        id="global-form"
        ref="form"
        class="flex-1 inert:opacity-60"
        :fields="global.fields"
        :layout="global"
        :initial="data"
        :doc="doc"
        :inert="readOnly"
        global
        :is-new="!doc.updatedAt"
        :localized="tr.localized.value"
        :defaults="tr.defaults.value"
        :missing="languages?.active === 'missing'"
        v-bind="drafts ? { saveDraft, publish, unpublish, discard } : { save }"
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
        :locales="tr.localized.value ? locales : undefined"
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
