<script setup lang="ts">
defineProps<{
  /** Path of the image for the light theme, from `public/`. */
  light: string;
  /** Path of the image for the dark theme, from `public/`. */
  dark: string;
  alt: string;
}>();
</script>

<template>
  <figure class="border-default bg-muted my-5 flex justify-center rounded-md border p-6">
    <img
      :src="light"
      :alt="alt"
      loading="lazy"
      class="border-accented w-full rounded-sm border [html.dark_&]:hidden"
    />
    <img
      :src="dark"
      :alt="alt"
      loading="lazy"
      class="border-accented/50 hidden w-full rounded-sm border [html.dark_&]:block"
    />
  </figure>
</template>
