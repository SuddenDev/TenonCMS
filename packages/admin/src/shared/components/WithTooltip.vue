<script setup lang="ts">
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";

// Shows `label` below the one element in the slot. Focus that a closing menu gives back opens no tooltip.
// It MUST NOT wrap a menu or popover trigger: that menu then loses its anchor and opens off screen.
defineProps<{ label: string }>();
</script>

<template>
  <Tooltip ignore-non-keyboard-focus>
    <TooltipTrigger as-child><slot /></TooltipTrigger>
    <TooltipContent side="bottom">{{ label }}</TooltipContent>
  </Tooltip>
</template>
