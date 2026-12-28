<script setup lang="ts">
import { ToolbarButton } from "reka-ui";
import type { AdminBarContext } from "@core/admin/index.d.ts";
// Deep per-icon import, an exception to the lazy `Icon.vue` rule: the bar MUST NOT load Icon.vue's chunk with every icon for its own glyphs.
import ChevronDown from "@lucide/vue/dist/esm/icons/chevron-down.mjs";
import { Button } from "@/shared/components/ui/button";
import { barText } from "./messages";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

const props = defineProps<{ ctx: AdminBarContext }>();

const text = barText();
const perspectives = [
  { value: "drafts", label: text.drafts },
  { value: "published", label: text.published },
] as const;

const select = (value: unknown) => {
  const perspective = value as AdminBarContext["perspective"];
  if (perspective !== props.ctx.perspective) props.ctx.setPerspective(perspective);
};
</script>

<template>
  <!-- The bar lives in a shadow root outside <body>, where a modal menu cannot set aria-hidden and logs an error. -->
  <DropdownMenu :modal="false">
    <DropdownMenuTrigger as-child>
      <ToolbarButton as-child>
        <Button variant="ghost" size="xs" data-testid="admin-bar-perspective-trigger">
          <span
            :data-perspective="ctx.perspective"
            class="data-[perspective=drafts]:bg-draft data-[perspective=published]:bg-published size-1.5 rounded-full"
            aria-hidden="true"
          />
          {{ ctx.perspective === "drafts" ? text.drafts : text.published }}
          <ChevronDown class="text-muted-foreground" />
        </Button>
      </ToolbarButton>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="start"
      :side="ctx.position.startsWith('top-') ? 'bottom' : 'top'"
      data-testid="admin-bar-perspective-menu"
    >
      <DropdownMenuRadioGroup :model-value="ctx.perspective" @update:model-value="select">
        <DropdownMenuRadioItem
          v-for="p in perspectives"
          :key="p.value"
          :value="p.value"
          class="py-1 text-xs"
        >
          {{ p.label }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
