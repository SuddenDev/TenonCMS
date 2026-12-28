<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { Button } from "@/shared/components/ui/button";
import {
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
} from "@/shared/components/ui/item";
import Icon from "@/shared/components/Icon.vue";

// `holder`: the user who holds the edit lock. `lost`: they took it over from this user.
defineProps<{ holder: { name: string }; lost: boolean }>();
const emit = defineEmits<{ takeover: [] }>();
const { t } = useI18n();
</script>

<template>
  <Item data-testid="lock-notice" variant="outline" class="border-warning/30 bg-warning/10 mt-4">
    <ItemMedia
      variant="icon"
      class="border-warning/30 bg-warning/10 text-warning dark:bg-warning/5 size-10 rounded-[6px] border"
    >
      <Icon name="circle-exclamation-point" class="text-base" />
    </ItemMedia>
    <ItemContent>
      <ItemTitle>{{ t("documents.conflictHeadline") }}</ItemTitle>
      <ItemDescription>
        {{
          t(lost ? "documents.lockLost" : "documents.lockedBy", {
            name: holder.name || t("documents.someone"),
          })
        }}
      </ItemDescription>
    </ItemContent>
    <ItemActions>
      <Button
        size="sm"
        class="bg-warning dark:bg-warning"
        data-testid="lock-takeover"
        @click="emit('takeover')"
      >
        {{ t("documents.takeOver") }}
      </Button>
    </ItemActions>
  </Item>
</template>
