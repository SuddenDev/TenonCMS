<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/shared/components/ui/native-select";
import { PAGE_SIZE, pageItems } from "./data-table";

// `total`: the number of rows on all pages. `sizes`: the page sizes to choose from, none for a fixed size.
const props = defineProps<{ total: number; sizes?: readonly number[] }>();
const page = defineModel<number>("page", { default: 1 });
const pageSize = defineModel<number>("pageSize", { default: PAGE_SIZE });
const { t } = useI18n();

const pages = computed(() => Math.max(1, Math.ceil(props.total / pageSize.value)));
const from = computed(() => (page.value - 1) * pageSize.value + 1);
const to = computed(() => Math.min(page.value * pageSize.value, props.total));
</script>

<template>
  <div
    v-if="total"
    data-testid="pagination"
    class="border-border text-muted-foreground flex h-11 shrink-0 items-center justify-between gap-2 border-t px-3 text-xs"
  >
    <span data-testid="range" class="tabular-nums">{{
      t("table.range", { from, to, total })
    }}</span>

    <nav v-if="pages > 1" class="flex items-center gap-0.5" :aria-label="t('table.pages')">
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        data-testid="page-prev"
        :aria-label="t('table.previous')"
        :disabled="page <= 1"
        @click="page--"
      >
        <Icon name="chevron-left" />
      </Button>
      <template v-for="(item, i) in pageItems(page, pages)" :key="i">
        <span v-if="item === '…'" class="px-1" aria-hidden="true">…</span>
        <Button
          v-else
          type="button"
          size="icon-xs"
          :variant="item === page ? 'secondary' : 'ghost'"
          class="tabular-nums"
          :data-testid="`page-${item}`"
          :aria-current="item === page ? 'page' : undefined"
          @click="page = item"
        >
          {{ item }}
        </Button>
      </template>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        data-testid="page-next"
        :aria-label="t('table.next')"
        :disabled="page >= pages"
        @click="page++"
      >
        <Icon name="chevron-right" />
      </Button>
    </nav>

    <NativeSelect
      v-if="sizes?.length"
      :model-value="pageSize"
      size="sm"
      class="h-7 text-xs tabular-nums"
      :aria-label="t('table.pageSize')"
      data-testid="page-size"
      @update:model-value="pageSize = Number($event)"
    >
      <NativeSelectOption v-for="s in sizes" :key="s" :value="s">
        {{ t("table.perPage", { count: s }) }}
      </NativeSelectOption>
    </NativeSelect>
  </div>
</template>
