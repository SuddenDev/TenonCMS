<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { onBeforeRouteLeave } from "vue-router";
import { toast } from "vue-sonner";
import { type ImportMode, readArchiveManifest } from "@core/transfer/format";
import { client, CmsError, schema } from "@/shared/api";
import { text } from "@/shared/i18n";
import { useLocale } from "@/shared/composables/useLocale";
import { allColumns } from "@/modules/documents/table/columns";
import { useCsvExport } from "@/modules/documents/table/composables/useCsvExport";
import { askConfirm } from "@/shared/composables/useAction";
import { useCsvSeparator } from "@/shared/composables/useCsvSeparator";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/components/ui/native-select";
import { Switch } from "@/shared/components/ui/switch";
import ConfirmDialog from "@/modules/users/components/ConfirmDialog.vue";

const { t } = useI18n();
useHead({ title: () => t("nav.backup") });

const hasMedia = computed(() => !!schema.value.collections?.media);
const withMedia = ref(true);
const exporting = ref(false);

async function download() {
  exporting.value = true;
  try {
    window.location.assign(await client.exportLink({ media: hasMedia.value && withMedia.value }));
  } catch (e) {
    toast.error((e as Error).message);
  } finally {
    exporting.value = false;
  }
}

// The media library has its own views and is part of the ZIP.
const collections = computed(() =>
  Object.entries(schema.value.collections ?? {}).filter(([name]) => name !== "media"),
);
const csvChoice = ref("");
const csvName = computed({
  get: () => csvChoice.value || collections.value[0]?.[0] || "",
  set: (name) => (csvChoice.value = name),
});
const separator = useCsvSeparator();
const { exportCsv, status: csvStatus } = useCsvExport();
const { locale } = useLocale();

async function downloadCsv() {
  const collection = schema.value.collections?.[csvName.value];
  if (!collection) return;

  try {
    await exportCsv({
      name: csvName.value,
      collection,
      columns: allColumns(collection),
      locale: collection.localized ? locale.value : undefined,
      separator: separator.value,
    });
  } catch (e) {
    toast.error((e as Error).message);
  }
}

const modes: ImportMode[] = ["replace", "merge", "missing"];
const mode = ref<ImportMode>("replace");
const file = ref<File>();
const fileInput = ref<HTMLInputElement>();
const busy = ref(false);
const progress = ref<number>();
// How the last import ended. It stays on the page, because the toast is gone after a few seconds.
const outcome = ref<{ failed: boolean; text: string }>();
const confirming = ref(false);
// The collections and globals of the file that the schema here does not have. The import leaves their content out.
const unknown = ref<string[]>([]);
const confirmText = computed(() => {
  const text = t(`backup.confirm.${mode.value}`);
  if (!unknown.value.length) return text;
  return `${t("backup.skipped", { names: unknown.value.join(", ") })} ${text}`;
});

function pick(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0];
}

// A file without a readable manifest goes on to the import, which says what is wrong with it.
async function review() {
  if (!file.value) return;
  try {
    const manifest = await readArchiveManifest(file.value);
    const check =
      manifest && (await client.checkImport(manifest, { mode: mode.value, skipUnknown: true }));
    unknown.value = check?.unknown ?? [];
    confirming.value = true;
  } catch (e) {
    toast.error((e as Error).message);
  }
}

// Browsers show their own text.
const holdTab = (event: BeforeUnloadEvent) => event.preventDefault();
// The import goes on after the editor leaves the page, so `restore()` keeps the tab open, not this component.
onBeforeRouteLeave(() => !busy.value || askConfirm(t("backup.leave"), t("backup.leaveText")));

function finish(failed: boolean, text: string) {
  outcome.value = { failed, text };
  if (failed) toast.error(text);
  else toast.success(text);
}

async function restore() {
  if (!file.value) return;
  confirming.value = false;
  outcome.value = undefined;
  busy.value = true;
  // Without media storage, the archive goes up in one request, which reports no progress.
  progress.value = hasMedia.value ? 0 : undefined;
  window.addEventListener("beforeunload", holdTab);
  try {
    const counts = await client.import(file.value, {
      mode: mode.value,
      skipUnknown: unknown.value.length > 0,
      onProgress: ({ loaded, total }) => (progress.value = Math.round((loaded / total) * 100)),
    });
    finish(false, t("backup.restored", { documents: counts.cms_documents, media: counts.media }));
  } catch (e) {
    finish(
      true,
      e instanceof CmsError && e.status === 413 ? t("backup.tooLarge") : (e as Error).message,
    );
  } finally {
    window.removeEventListener("beforeunload", holdTab);
    busy.value = false;
    progress.value = undefined;
  }
}

const restoreLabel = computed(() => {
  if (!busy.value) return t("backup.restoreAction");
  if (progress.value === undefined || progress.value === 100) return t("backup.importing");
  return t("backup.uploading", { percent: progress.value });
});
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-4 p-4">
    <Card>
      <CardHeader>
        <CardTitle>{{ t("backup.download") }}</CardTitle>
        <CardDescription>{{ t("backup.downloadText") }}</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup class="gap-6">
          <label v-if="hasMedia" class="flex items-center gap-2 text-sm">
            <Switch v-model="withMedia" />
            {{ t("backup.includeMedia") }}
          </label>
          <Button class="justify-self-start" :disabled="exporting" @click="download">
            <Icon v-if="exporting" name="loader-circle" class="animate-spin" />
            {{ t(exporting ? "backup.preparing" : "backup.downloadAction") }}
          </Button>
        </FieldGroup>
      </CardContent>
    </Card>

    <Card v-if="collections.length">
      <CardHeader>
        <CardTitle>{{ t("backup.csv.title") }}</CardTitle>
        <CardDescription>{{ t("backup.csv.text") }}</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup class="gap-6">
          <Field>
            <FieldLabel for="backup-csv-collection">{{ t("backup.csv.collection") }}</FieldLabel>
            <NativeSelect
              id="backup-csv-collection"
              v-model="csvName"
              class="w-full"
              data-testid="csv-collection"
            >
              <NativeSelectOption v-for="[name, c] in collections" :key="name" :value="name">
                {{ text(c.label) ?? name }}
              </NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel for="backup-csv-separator">{{ t("table.separator") }}</FieldLabel>
            <Input
              id="backup-csv-separator"
              v-model="separator"
              maxlength="1"
              placeholder=","
              autocomplete="off"
              class="w-12 font-mono"
              data-testid="csv-separator"
              @focus="($event.target as HTMLInputElement).select()"
            />
            <FieldDescription>{{ t("table.separatorHint") }}</FieldDescription>
          </Field>
          <Button
            class="justify-self-start tabular-nums"
            :disabled="!!csvStatus"
            data-testid="csv-download"
            @click="downloadCsv"
          >
            <Icon v-if="csvStatus" name="loader-circle" class="animate-spin" />
            {{ csvStatus ?? t("backup.csv.action") }}
          </Button>
        </FieldGroup>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>{{ t("backup.restore") }}</CardTitle>
        <CardDescription>{{ t("backup.restoreText") }}</CardDescription>
      </CardHeader>
      <CardContent>
        <form :aria-busy="busy" @submit.prevent="review">
          <FieldGroup class="gap-6">
            <fieldset :disabled="busy" class="contents">
              <Field>
                <FieldLabel>{{ t("backup.file") }}</FieldLabel>
                <div class="flex items-center gap-3">
                  <Button type="button" variant="outline" @click="fileInput?.click()">
                    {{ t("backup.choose") }}
                  </Button>
                  <span class="text-muted-foreground truncate text-sm">
                    {{ file?.name ?? t("backup.noFile") }}
                  </span>
                </div>
                <input
                  ref="fileInput"
                  type="file"
                  class="hidden"
                  accept=".zip,application/zip"
                  @change="pick"
                />
              </Field>
              <Field>
                <FieldLabel for="backup-mode">{{ t("backup.mode") }}</FieldLabel>
                <NativeSelect id="backup-mode" v-model="mode" class="w-full">
                  <NativeSelectOption v-for="m in modes" :key="m" :value="m">
                    {{ t(`backup.modes.${m}`) }}
                  </NativeSelectOption>
                </NativeSelect>
                <FieldDescription>{{ t(`backup.modeHints.${mode}`) }}</FieldDescription>
              </Field>
            </fieldset>
            <Button
              type="submit"
              class="justify-self-start"
              :variant="mode === 'replace' ? 'destructive' : 'default'"
              :disabled="busy || !file"
              data-testid="import-submit"
            >
              <Icon v-if="busy" name="loader-circle" class="animate-spin" />
              {{ restoreLabel }}
            </Button>
            <p
              v-if="outcome"
              :role="outcome.failed ? 'alert' : 'status'"
              class="text-sm"
              :class="outcome.failed ? 'text-destructive' : 'text-muted-foreground'"
              data-testid="import-outcome"
            >
              {{ outcome.text }}
            </p>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>

    <p class="text-muted-foreground text-sm">{{ t("backup.notIncluded") }}</p>

    <ConfirmDialog
      v-model:open="confirming"
      :title="t('backup.confirmTitle')"
      :text="confirmText"
      :action="t('backup.restoreAction')"
      :destructive="mode === 'replace'"
      @confirm="restore"
    />
  </div>
</template>
