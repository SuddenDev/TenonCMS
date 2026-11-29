<script setup lang="ts">
import type { BlockOf } from "tenoncms/client";

const props = defineProps<{ block: BlockOf<"image"> }>();
const edit = useBlockEdit(props.block);
</script>

<template>
  <figure class="wrap figure">
    <TenonImage
      :image="block.image"
      sizes="(min-width: 1200px) 1120px, 100vw"
      :data-cms="edit('image')"
    />
    <TenonRichtext
      v-if="block.caption"
      as="figcaption"
      :content="block.caption"
      :data-cms="edit('caption')"
    />
  </figure>
</template>
