<script setup lang="ts">
import { useI18n } from "vue-i18n";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/components/ui/alert-dialog";

// Asks before an action. The default slot is the button that opens the dialog. Without one, the caller sets `open`.
withDefaults(
  defineProps<{
    title: string;
    text: string;
    action: string;
    destructive?: boolean;
    /** Both buttons, e.g. while the action runs. */
    disabled?: boolean;
    testId?: string;
  }>(),
  { testId: "confirm-action" },
);
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ confirm: [] }>();
const { t } = useI18n();
</script>

<template>
  <AlertDialog v-model:open="open">
    <AlertDialogTrigger v-if="$slots.default" as-child><slot /></AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ title }}</AlertDialogTitle>
        <AlertDialogDescription>{{ text }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel :disabled="disabled">{{ t("common.cancel") }}</AlertDialogCancel>
        <AlertDialogAction
          :data-testid="testId"
          :variant="destructive ? 'destructive' : 'default'"
          :disabled="disabled"
          @click="emit('confirm')"
        >
          {{ action }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
