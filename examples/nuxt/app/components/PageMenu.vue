<script setup lang="ts">
defineProps<{ pages: MenuPage[] }>();
const { localePath } = useLocale();
</script>

<template>
  <ul>
    <li v-for="page in pages" :key="page.id">
      <NuxtLink :to="localePath(page.path)">{{ page.title }}</NuxtLink>
      <PageMenu v-if="page.children.length" :pages="page.children" />
    </li>
  </ul>
</template>

<style scoped>
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
ul ul {
  padding-left: 1rem;
}
</style>
