<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/shared/components/ui/item";

// `count`: how many documents sit directly inside this one. `view`: the button's text.
defineProps<{ count: number; view: string }>();
const emit = defineEmits<{ view: [] }>();
const { t } = useI18n();
</script>

<template>
  <Item variant="outline" class="border-info/30 bg-info/5 mt-4" data-testid="nested-notice">
    <ItemMedia
      variant="icon"
      class="border-info/30 bg-info/10 text-info size-10 rounded-[6px] border"
    >
      <Icon name="list-tree" class="text-base" />
    </ItemMedia>
    <ItemContent>
      <ItemTitle>{{ t("nested.notice.title") }}</ItemTitle>
      <ItemDescription>{{ t("nested.notice.description", { count }, count) }}</ItemDescription>
    </ItemContent>
    <ItemActions>
      <Button
        size="sm"
        class="bg-info hover:bg-info/70 dark:bg-info dark:hover:bg-info/70"
        data-testid="nested-notice-view"
        @click="emit('view')"
      >
        {{ view }}
      </Button>
    </ItemActions>
  </Item>
</template>
