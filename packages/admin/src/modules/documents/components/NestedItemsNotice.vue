<script setup lang="ts">
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";

// `count`: how many documents sit directly inside this one. `view`: the text that names the action.
defineProps<{ count: number; view: string }>();
const emit = defineEmits<{ view: [] }>();
</script>

<template>
  <Button
    type="button"
    variant="outline"
    class="text-muted-foreground mt-4 w-full justify-start font-normal"
    data-testid="nested-notice"
    @click="emit('view')"
  >
    <Icon name="list-tree" />
    <span class="min-w-0 flex-1 truncate text-left">{{ view }}</span>
    <span>{{ count }}</span>
    <Icon name="chevron-right" class="cn-rtl-flip opacity-50" />
  </Button>
</template>
