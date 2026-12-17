<script setup lang="ts">
import { computed, ref, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { client } from "@/shared/api";
import { structureChanges } from "@/modules/documents/sync-structure";
import type { AppliedStructure } from "../../../../../core/src/content/writes/sync-structure";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { Button } from "@/shared/components/ui/button";

// On Content structure: makes every document of collection `name` follow its saved setting, after a dry run that the
// dialog shows. Globals have one document, so their switch is enough.
const props = defineProps<{ name: string; label: string; disabled?: boolean }>();
const emit = defineEmits<{ applied: [] }>();
const i18n = useI18n();
const { t } = i18n;

const open = ref(false);
const busy = ref(false);
const error = ref("");
const pending = shallowRef<AppliedStructure>();
const description = computed(() => {
  const p = pending.value;
  if (!p) return "";
  return [
    t("structure.applyCount", p.documents),
    ...structureChanges(p.locales, undefined, i18n),
  ].join(" ");
});

async function ask() {
  error.value = "";
  try {
    pending.value = await client.applySyncStructure(props.name, { dryRun: true });
    open.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  }
}

async function apply() {
  busy.value = true;
  try {
    await client.applySyncStructure(props.name);
    emit("applied");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <Button
      type="button"
      variant="outline"
      size="sm"
      :disabled="busy || disabled"
      :data-testid="`structure-apply-${name}`"
      @click="ask"
    >
      {{ t("structure.apply") }}
    </Button>
    <p v-if="error" class="text-destructive text-sm" role="alert">{{ error }}</p>
    <AlertDialog v-model:open="open">
      <AlertDialogContent v-if="pending">
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("structure.applyConfirm", { name: label }) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ description }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="apply">{{ t("structure.applyAction") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
