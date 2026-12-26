<script setup lang="ts">
import { Toaster as Sonner, type ToasterProps } from "vue-sonner";
import { useTheme } from "@/shared/composables/useTheme";
import { Spinner } from "@/shared/components/ui/spinner";

const props = withDefaults(defineProps<ToasterProps>(), {
  position: "top-center",
  richColors: true,
});
const theme = useTheme();
// A toast with a button shows it below the text, in line with the text. 23px is the icon with its margins and the gap.
const stacked =
  "has-[[data-button]]:flex-wrap has-[[data-button]]:[&>[data-content]]:grow has-[[data-button]]:[&>[data-content]]:basis-[calc(100%-2rem)] [&>[data-button]]:mt-1.5 [&>[data-button]]:ml-[23px]!";
</script>

<template>
  <Sonner
    v-bind="props"
    :theme="props.theme ?? (theme === 'auto' ? 'system' : theme)"
    :toast-options="{
      ...props.toastOptions,
      class: [stacked, props.toastOptions?.class].join(' '),
    }"
    :style="{
      fontFamily: 'var(--font-sans)',
      pointerEvents: 'auto',
      '--normal-bg': 'var(--popover)',
      '--normal-text': 'var(--popover-foreground)',
      '--normal-border': 'var(--border)',
      ...props.style,
    }"
  >
    <template #loading-icon><Spinner /></template>
  </Sonner>
</template>
