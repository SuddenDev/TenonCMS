<script setup lang="ts">
import { useI18n } from "vue-i18n";
import ConfirmDialog from "@/shared/components/ConfirmDialog.vue";

withDefaults(defineProps<{ name?: string; count?: number; disabled?: boolean }>(), {
  count: 1,
  disabled: false,
});
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ confirm: [] }>();
const { t } = useI18n();
</script>

<template>
  <ConfirmDialog
    v-model:open="open"
    :title="name ? t('media.deleteTitle', { name }) : t('media.deleteSelectedTitle', { count })"
    :text="t(name ? 'media.deleteText' : 'media.deleteSelectedText')"
    :action="t('common.delete')"
    :disabled="disabled"
    destructive
    test-id="media-delete-confirm"
    @confirm="emit('confirm')"
  >
    <template v-if="$slots.default" #default><slot /></template>
  </ConfirmDialog>
</template>
