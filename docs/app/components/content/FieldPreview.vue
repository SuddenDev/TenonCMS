<script setup lang="ts">
defineProps<{
  /** File name in `public/images/fields/` without `-light.png` or `-dark.png`. */
  name: string;
  alt?: string;
}>();
</script>

<template>
  <ThemedImage
    :light="`/images/fields/${name}-light.png`"
    :dark="`/images/fields/${name}-dark.png`"
    :alt="alt ?? `The ${name} field in the admin`"
  />
</template>
