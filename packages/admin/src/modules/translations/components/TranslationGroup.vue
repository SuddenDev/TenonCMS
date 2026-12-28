<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Textarea } from "@/shared/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import type { TextGroup } from "../translations";

// One group of texts that folds. `set` gets the key of a text and its new value, `null` to go back to the code default.
defineProps<{
  group: TextGroup;
  readOnly: boolean;
  /** The name of the language of the texts. */
  language: string;
  defaultLanguage: string;
}>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ set: [key: string, value: string | null] }>();
const { t } = useI18n();
</script>

<template>
  <Collapsible
    v-model:open="open"
    as="section"
    :aria-label="group.label"
    class="border-border bg-card overflow-hidden rounded-xl border"
  >
    <h3>
      <CollapsibleTrigger
        class="bg-muted/50 flex min-h-10 w-full items-center gap-2 px-3 text-left text-base font-semibold md:text-sm dark:bg-transparent"
        :data-testid="`translations-group-${group.group}`"
      >
        <Icon
          name="chevron-right"
          class="text-muted-foreground transition-transform"
          :class="{ 'rotate-90': open }"
        />
        {{ group.label }}
        <span class="text-muted-foreground font-normal">{{ group.rows.length }}</span>
        <span v-if="group.missing" class="text-warning ml-auto text-sm font-normal md:text-xs">
          {{ t("translations.missingCount", group.missing) }}
        </span>
      </CollapsibleTrigger>
    </h3>
    <CollapsibleContent class="dark:bg-muted/50">
      <div
        v-for="r in group.rows"
        :key="r.key"
        class="border-border grid grid-cols-[minmax(0,1fr)_2rem] items-center gap-x-2 gap-y-2 border-t p-3 sm:grid-cols-[minmax(0,36%)_minmax(0,1fr)_2rem] sm:py-2.5 sm:pr-2 sm:pl-4"
        :data-testid="`translations-row-${r.id}`"
      >
        <div class="min-w-0">
          <div class="text-base break-words md:text-sm">{{ r.from }}</div>
          <div class="text-muted-foreground text-sm md:text-xs">{{ r.label }}</div>
        </div>
        <Textarea
          rows="1"
          class="min-h-9 resize-none py-1.5 max-sm:order-last max-sm:col-span-2"
          :class="{ 'bg-warning/10 dark:bg-warning/15': r.missing }"
          :model-value="r.value"
          :placeholder="r.codeDefault ?? t('translations.translateTo', { language })"
          :aria-label="`${group.label}, ${r.label}, ${language}`"
          :readonly="readOnly"
          :data-testid="`translations-text-${r.id}`"
          @update:model-value="(v) => emit('set', r.key, String(v))"
        />
        <div v-if="!readOnly" class="max-sm:-mr-2">
          <Tooltip v-if="r.missing">
            <TooltipTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                :aria-label="t('translations.copy', { language: defaultLanguage })"
                :data-testid="`translations-copy-${r.id}`"
                @click="emit('set', r.key, r.from)"
              >
                <Icon name="copy" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {{ t("translations.copy", { language: defaultLanguage }) }}
            </TooltipContent>
          </Tooltip>
          <Tooltip v-else-if="r.changed && r.codeDefault">
            <TooltipTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                :aria-label="t('translations.reset')"
                :data-testid="`translations-reset-${r.id}`"
                @click="emit('set', r.key, null)"
              >
                <Icon name="rotate-ccw" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{{ t("translations.reset") }}</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </CollapsibleContent>
  </Collapsible>
</template>
