<script setup lang="ts">
import type { BlockOf } from "tenoncms/client";

const props = defineProps<{ block: BlockOf<"text"> }>();
const edit = useBlockEdit(props.block);
</script>

<template>
  <section class="wrap">
    <div class="split text">
      <h2 :data-cms="edit('title')">{{ block.title }}</h2>
      <TenonRichtext :content="block.body" class="prose" :data-cms="edit('body')" />
    </div>
  </section>
</template>
