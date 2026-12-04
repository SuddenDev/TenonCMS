<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import type { TableColumn } from "@/modules/documents/table/columns";
import type { TableFilter } from "@/modules/documents/table/filters";
import TableFilterForm from "./TableFilterForm.vue";
import type { useChoices } from "@/modules/documents/table/composables/useChoices";

// Two steps: pick a column, then set its condition. `compact` shows the button as an icon.
const props = defineProps<{
  columns: TableColumn[];
  label: (column: TableColumn) => string;
  choices: ReturnType<typeof useChoices>;
  compact?: boolean;
}>();
const emit = defineEmits<{ add: [filter: TableFilter] }>();
const { t } = useI18n();

const open = ref(false);
const column = ref<TableColumn>();

watch(open, (o) => o && (column.value = undefined));

const filterable = computed(() => props.columns.filter((c) => c.filterable));

function add(filter: TableFilter) {
  emit("add", filter);
  open.value = false;
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <Button
        type="button"
        variant="ghost"
        :size="compact ? 'icon-xs' : 'sm'"
        :aria-label="compact ? t('table.filter') : undefined"
        data-testid="filter-button"
      >
        <Icon name="list-filter" /><template v-if="!compact">{{ t("table.filter") }}</template>
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" class="w-64 gap-1 p-1" data-testid="filter-menu">
      <template v-if="!column">
        <p class="text-muted-foreground px-2 py-1 text-xs">{{ t("table.filterBy") }}</p>
        <Button
          v-for="c in filterable"
          :key="c.key"
          type="button"
          variant="ghost"
          size="sm"
          class="justify-start font-normal"
          :data-testid="`filter-column-${c.key}`"
          @click="column = c"
        >
          {{ label(c) }}
        </Button>
      </template>
      <div v-else class="flex flex-col gap-2 p-1">
        <div class="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            :aria-label="t('common.back')"
            @click="column = undefined"
          >
            <Icon name="chevron-left" />
          </Button>
          <span class="text-sm font-medium">{{ label(column) }}</span>
        </div>
        <TableFilterForm
          :key="column.key"
          :column="column"
          :label="label(column)"
          :choices="choices"
          @apply="add"
        />
      </div>
    </PopoverContent>
  </Popover>
</template>
