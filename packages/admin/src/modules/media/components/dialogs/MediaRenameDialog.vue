<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { errorMessage, fieldErrors } from "@/shared/api";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";

const props = defineProps<{
  name: string;
  label: string;
  /** Renames to the trimmed input. A rejection shows as the error and keeps the dialog open. */
  rename: (name: string) => Promise<void>;
}>();
const open = defineModel<boolean>("open", { required: true });
/** On while the rename runs, so the owner can lock what the rename touches. */
const busy = defineModel<boolean>("busy", { default: false });
const { t } = useI18n();
const id = useId();
const name = ref(props.name);
const error = ref("");
const canSubmit = computed(
  () => !busy.value && !!name.value.trim() && name.value.trim() !== props.name,
);

watch(
  open,
  (value) => {
    if (!value) return;
    name.value = props.name;
    error.value = "";
  },
  { immediate: true },
);

async function submit() {
  if (!canSubmit.value) return;
  error.value = "";
  busy.value = true;
  try {
    await props.rename(name.value.trim());
    open.value = false;
  } catch (e) {
    error.value = fieldErrors(e).join("; ") || errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="!busy && (open = $event)">
    <DialogContent :aria-describedby="undefined" :show-close-button="!busy">
      <DialogHeader>
        <DialogTitle>{{ t("media.renameTitle", { name: props.name }) }}</DialogTitle>
      </DialogHeader>
      <form :id="id" class="space-y-2" @submit.prevent="submit">
        <Label :for="`${id}-name`">{{ label }}</Label>
        <Input
          :id="`${id}-name`"
          data-testid="media-rename-name"
          v-model="name"
          required
          :disabled="busy"
          :aria-invalid="!!error"
          :aria-describedby="error ? `${id}-error` : undefined"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <p
          v-if="error"
          data-testid="media-rename-error"
          :id="`${id}-error`"
          class="text-destructive text-sm"
          role="alert"
        >
          {{ error }}
        </p>
      </form>
      <DialogFooter>
        <Button type="button" variant="outline" :disabled="busy" @click="open = false">{{
          t("common.cancel")
        }}</Button>
        <Button data-testid="media-rename-submit" type="submit" :form="id" :disabled="!canSubmit">{{
          t("media.rename")
        }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
