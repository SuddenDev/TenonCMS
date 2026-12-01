<script setup lang="ts">
import type { TabsListProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { TabsList } from "reka-ui";
import { cn } from "@/shared/utils";

const props = defineProps<TabsListProps & { class?: HTMLAttributes["class"] }>();

const delegatedProps = reactiveOmit(props, "class");
</script>

<template>
  <div
    data-slot="tabs-list-frame"
    :class="cn('border-border inline-flex w-fit max-w-full rounded-xl border p-1', props.class)"
  >
    <TabsList
      data-slot="tabs-list"
      v-bind="delegatedProps"
      class="text-muted-foreground scroll-fade-x scroll-fade-12 flex w-full scrollbar-none items-center justify-start gap-1 overflow-x-auto p-1 [--scroll-fade-reveal:calc(var(--spacing)*4)]"
    >
      <slot />
    </TabsList>
  </div>
</template>
