<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { type Perspective } from "@/shared/api";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { usePerspective } from "@/shared/composables/usePerspective";

// Switches between Drafts and Published. The layout shows the error of a failed switch.
const { t } = useI18n();
const { perspective, set, switching } = usePerspective();
const perspectives = [
  { value: "drafts", label: "common.drafts" },
  { value: "published", label: "common.published" },
] as const;
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" size="sm" class="gap-1.5 text-xs sm:pr-1.5" :disabled="switching">
        <span
          :data-perspective="perspective"
          class="size-2 rounded-full data-[perspective=drafts]:bg-amber-500 data-[perspective=published]:bg-emerald-500"
          aria-hidden="true"
        />
        <span class="max-sm:sr-only">{{
          t(perspective === "drafts" ? "common.drafts" : "common.published")
        }}</span>
        <Icon name="chevron-down" class="max-sm:hidden" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuRadioGroup
        :model-value="perspective"
        @update:model-value="(p) => set(p as Perspective)"
      >
        <DropdownMenuRadioItem v-for="p in perspectives" :key="p.value" :value="p.value">
          {{ t(p.label) }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
