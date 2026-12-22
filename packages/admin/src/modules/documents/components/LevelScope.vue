<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { Button } from "@/shared/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";

// What a search or filter of a nested collection covers: the current level or every level. `others`: the matches in
// other levels, shown as a hint while the search covers the current level. `0` or `undefined` shows none.
defineProps<{ others?: number }>();
const all = defineModel<boolean>("all", { required: true });
const { t } = useI18n();
</script>

<template>
  <div class="border-border flex flex-col gap-1.5 border-b px-3 py-1.5">
    <div class="flex items-center gap-2">
      <span class="text-muted-foreground text-xs">{{ t("nested.levels") }}</span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        required
        :model-value="all ? 'all' : 'current'"
        :aria-label="t('nested.levels')"
        @update:model-value="(value) => value && (all = value === 'all')"
      >
        <ToggleGroupItem value="current" class="text-xs" data-testid="levels-current">
          {{ t("nested.currentLevel") }}
        </ToggleGroupItem>
        <ToggleGroupItem value="all" class="text-xs" data-testid="levels-all">
          {{ t("nested.allLevels") }}
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
    <p
      v-if="!all && others"
      class="text-muted-foreground flex flex-wrap items-center gap-1 text-xs"
      data-testid="levels-hint"
    >
      {{ t("nested.otherMatches", { count: others }, others) }}
      <Button
        variant="link"
        size="xs"
        class="h-auto p-0"
        data-testid="levels-hint-show"
        @click="all = true"
      >
        {{ t("nested.show") }}
      </Button>
    </p>
  </div>
</template>
