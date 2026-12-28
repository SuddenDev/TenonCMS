<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { onBeforeRouteLeave } from "vue-router";
import { toast } from "vue-sonner";
import { type ImportMode, readArchiveManifest } from "@core/transfer/format";
import { client, CmsError, errorMessage } from "@/shared/api";
import { askConfirm } from "@/shared/composables/useAction";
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
import { NativeSelect, NativeSelectOption } from "@/shared/components/ui/native-select";
import ConfirmDialog from "@/shared/components/ConfirmDialog.vue";

const props = defineProps<{ hasMedia: boolean }>();
const { t } = useI18n();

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
    toast.error(errorMessage(e));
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
  progress.value = props.hasMedia ? 0 : undefined;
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
      e instanceof CmsError && e.status === 413 ? t("backup.tooLarge") : errorMessage(e),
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

  <ConfirmDialog
    v-model:open="confirming"
    :title="t('backup.confirmTitle')"
    :text="confirmText"
    :action="t('backup.restoreAction')"
    :destructive="mode === 'replace'"
    @confirm="restore"
  />
</template>
