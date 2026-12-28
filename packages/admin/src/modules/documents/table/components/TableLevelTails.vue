<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { LEVEL_INDENT } from "@/shared/components/data-table/useRowDrag";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { TableCell, TableRow } from "@/shared/components/ui/table";
import type { LevelTail } from "@/modules/documents/table/composables/useTableTree";

// The table rows below the last document of a level that still loads, failed to load or has more. `span`: the columns
// of the table.
defineProps<{ tails: LevelTail[]; span: number }>();
const emit = defineEmits<{ retry: [parent: string]; more: [parent: string] }>();
const { t } = useI18n();
</script>

<template>
  <TableRow
    v-for="tail in tails"
    :key="tail.parent"
    class="border-border/60 hover:bg-transparent"
    :data-level="tail.level"
    data-level-end
    :data-testid="`nested-${tail.state}-row-${tail.parent}`"
  >
    <TableCell class="h-9 w-9 p-0" />
    <TableCell :colspan="span - 1" class="h-9 px-3 py-0">
      <div
        class="flex items-center gap-2"
        :style="{ paddingInlineStart: `${tail.level * LEVEL_INDENT + 1.375}rem` }"
      >
        <Skeleton
          v-if="tail.state === 'loading'"
          role="status"
          class="h-3.5 w-32"
          :aria-label="t('common.loading')"
        />
        <span
          v-else-if="tail.state === 'failed'"
          class="text-destructive truncate"
          role="alert"
          :data-testid="`nested-failed-${tail.parent}`"
        >
          {{ tail.failure }}
        </span>
        <Button
          v-if="tail.state === 'failed'"
          type="button"
          variant="outline"
          size="xs"
          :data-testid="`nested-retry-${tail.parent}`"
          @click="emit('retry', tail.parent)"
        >
          {{ t("common.retry") }}
        </Button>
        <Button
          v-else-if="tail.state === 'more'"
          type="button"
          variant="ghost"
          size="xs"
          class="text-muted-foreground -ms-2"
          :data-testid="`nested-more-${tail.parent}`"
          @click="emit('more', tail.parent)"
        >
          {{ t("nested.more") }}
        </Button>
      </div>
    </TableCell>
  </TableRow>
</template>
