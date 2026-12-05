<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";

// The bar of the selected rows. A button shows only for what the user MAY do.
defineProps<{ count: number; busy?: boolean; publish?: boolean; remove?: boolean }>();
const emit = defineEmits<{ publish: []; unpublish: []; remove: []; clear: [] }>();
const { t } = useI18n();
</script>

<template>
  <div
    data-testid="bulk-bar"
    role="toolbar"
    :aria-label="t('table.bulk')"
    class="bg-popover text-popover-foreground ring-foreground/10 flex max-w-full items-center gap-1 rounded-lg p-1 pl-3 text-sm shadow-md ring-1"
  >
    <span class="mr-1 whitespace-nowrap tabular-nums" data-testid="bulk-count">{{
      t("table.selected", { count })
    }}</span>
    <template v-if="publish">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        :disabled="busy"
        data-testid="bulk-publish"
        @click="emit('publish')"
      >
        {{ t("documents.publish") }}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        :disabled="busy"
        data-testid="bulk-unpublish"
        @click="emit('unpublish')"
      >
        {{ t("documents.unpublish") }}
      </Button>
    </template>
    <Button
      v-if="remove"
      type="button"
      variant="ghost"
      size="sm"
      class="text-destructive hover:text-destructive"
      :disabled="busy"
      data-testid="bulk-delete"
      @click="emit('remove')"
    >
      {{ t("common.delete") }}
    </Button>
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      :aria-label="t('table.clearSelection')"
      data-testid="bulk-clear"
      @click="emit('clear')"
    >
      <Icon name="x" />
    </Button>
  </div>
</template>
