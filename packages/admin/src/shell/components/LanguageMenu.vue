<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { useLocale } from "@/shared/composables/useLocale";
import { localeLabel } from "@/shared/locale";

// Picks the language the admin edits and lists in.
const { t } = useI18n();
const { locales, locale, select } = useLocale();
</script>

<template>
  <DropdownMenu v-if="locales.length">
    <DropdownMenuTrigger as-child>
      <Button
        variant="ghost"
        size="sm"
        class="gap-1.5 text-xs sm:pr-1.5"
        :aria-label="t('nav.language')"
      >
        {{ locale?.toUpperCase() }}
        <Icon name="chevron-down" class="max-sm:hidden" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuRadioGroup
        :model-value="locale"
        @update:model-value="(l) => select(l as string)"
      >
        <DropdownMenuRadioItem v-for="l in locales" :key="l" :value="l">
          {{ localeLabel(l) }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
