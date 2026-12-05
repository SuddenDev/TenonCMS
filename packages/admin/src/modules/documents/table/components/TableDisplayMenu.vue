<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/shared/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { Toggle } from "@/shared/components/ui/toggle";
import type { TableColumn } from "@/modules/documents/table/columns";

// `visible`: the keys of the columns on show, in order. `sort`: `key` or `-key`, `undefined` for `defaultSort`.
// `customOrder` offers the custom order of an orderable collection.
const props = defineProps<{
  columns: TableColumn[];
  label: (column: TableColumn) => string;
  changed: boolean;
  defaultSort: string;
  customOrder?: boolean;
}>();
const visible = defineModel<string[]>("visible", { required: true });
const sort = defineModel<string | undefined>("sort");
const emit = defineEmits<{ reset: [] }>();
const { t } = useI18n();

const sorts = computed(() => [
  ...(props.customOrder ? [{ key: "custom", label: t("table.customOrder") }] : []),
  ...props.columns.filter((c) => c.sortable).map((c) => ({ key: c.key, label: props.label(c) })),
]);
const key = computed(() => (sort.value ?? props.defaultSort).replace(/^-/, ""));
const descending = computed(() => (sort.value ?? props.defaultSort).startsWith("-"));

const set = (k: string, desc: boolean) => {
  const next = desc ? `-${k}` : k;
  sort.value = next === props.defaultSort ? undefined : next;
};
// The last column stays, so the table never has none.
const toggle = (k: string, on: boolean) => {
  if (on) visible.value = [...visible.value, k];
  else if (visible.value.length > 1) visible.value = visible.value.filter((v) => v !== k);
};
</script>

<template>
  <Popover>
    <PopoverTrigger as-child>
      <Button type="button" variant="ghost" size="sm" data-testid="display-button">
        <Icon name="sliders-horizontal" />{{ t("table.display") }}
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" class="w-72 gap-3 p-3" data-testid="display-menu">
      <div class="flex flex-col gap-1.5">
        <p class="text-muted-foreground text-xs">{{ t("table.ordering") }}</p>
        <div class="flex items-center gap-1.5">
          <NativeSelect
            :model-value="key"
            class="min-w-0 flex-1"
            size="sm"
            :aria-label="t('table.ordering')"
            data-testid="display-sort"
            @update:model-value="set(String($event), descending)"
          >
            <NativeSelectOption v-for="s in sorts" :key="s.key" :value="s.key">
              {{ s.label }}
            </NativeSelectOption>
          </NativeSelect>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            data-testid="display-direction"
            :aria-label="t(descending ? 'table.descending' : 'table.ascending')"
            :title="t(descending ? 'table.descending' : 'table.ascending')"
            @click="set(key, !descending)"
          >
            <Icon :name="descending ? 'arrow-down' : 'arrow-up'" />
          </Button>
        </div>
      </div>
      <div class="flex flex-col gap-1.5">
        <p class="text-muted-foreground text-xs">{{ t("table.columns") }}</p>
        <div class="flex flex-wrap gap-1">
          <Toggle
            v-for="c in columns"
            :key="c.key"
            variant="outline"
            size="sm"
            class="text-muted-foreground data-[state=on]:text-foreground h-6 px-2 text-xs"
            :data-testid="`display-column-${c.key}`"
            :model-value="visible.includes(c.key)"
            :disabled="visible.length === 1 && visible.includes(c.key)"
            @update:model-value="toggle(c.key, $event)"
          >
            {{ label(c) }}
          </Toggle>
        </div>
      </div>
      <Button
        v-if="changed"
        type="button"
        variant="ghost"
        size="sm"
        class="text-muted-foreground justify-start"
        data-testid="display-reset"
        @click="emit('reset')"
      >
        {{ t("table.reset") }}
      </Button>
    </PopoverContent>
  </Popover>
</template>
