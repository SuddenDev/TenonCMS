<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { Item, ListField } from "@/modules/documents/fields/items";
import {
  injectItemTree,
  type MoveTarget,
} from "@/modules/documents/fields/composables/useItemTree";
import Icon from "@/shared/components/Icon.vue";
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/shared/components/ui/dropdown-menu";

// The "Move to" entry of an item's menu: the keyboard path for drag and drop. `name` is how the view names a list.
const props = defineProps<{
  item: Item;
  field: ListField;
  path: string;
  name: (target: MoveTarget) => string;
}>();
const { t } = useI18n();
const tree = injectItemTree();

// Computed only once the submenu renders.
const targets = computed(() =>
  tree.targets({ path: props.path, item: props.item, field: props.field }),
);
</script>

<template>
  <DropdownMenuSub>
    <DropdownMenuSubTrigger>
      <Icon name="corner-down-right" />{{ t("items.moveTo") }}
    </DropdownMenuSubTrigger>
    <DropdownMenuSubContent class="max-h-80 overflow-y-auto">
      <DropdownMenuItem
        v-for="target in targets"
        :key="target.path"
        :style="{ paddingLeft: `${0.5 + target.depth * 0.75}rem` }"
        @select="tree.moveTo(path, target.path, target.index)"
      >
        <span class="truncate">{{ name(target) }}</span>
      </DropdownMenuItem>
      <DropdownMenuItem v-if="!targets.length" disabled>
        {{ t("items.noTargets") }}
      </DropdownMenuItem>
    </DropdownMenuSubContent>
  </DropdownMenuSub>
</template>
