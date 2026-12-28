<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { Nested } from "@core/schema";
import { untypedClient } from "@/shared/api";
import { Button } from "@/shared/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { levelWhere } from "@/modules/documents/levels/nested";

// What a search or filter of the first pane of collection `name` covers: the top level or every level.
// `where`: the search and the filters. `read`: the read options of the list's language.
const props = defineProps<{
  name: string;
  nested: Nested;
  where: Record<string, unknown>;
  read: Record<string, unknown>;
}>();
const all = defineModel<boolean>("all", { required: true });
const { t } = useI18n();

// While the search covers the top level alone, the hint counts its matches in the other levels.
const others = ref(0);
let hints = 0;
watch(
  () => JSON.stringify([props.where, props.read, all.value]),
  async () => {
    const at = ++hints;
    others.value = 0;
    if (all.value) return;
    const { where, read } = props;
    try {
      const [every, here] = await Promise.all([
        untypedClient.count(props.name, { where, ...read }),
        untypedClient.count(props.name, {
          where: { ...where, ...levelWhere(props.nested, undefined) },
          ...read,
        }),
      ]);
      if (at === hints) others.value = Math.max(every - here, 0);
    } catch {
      // The list works without the hint.
    }
  },
  { immediate: true },
);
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
