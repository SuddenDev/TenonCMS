<script setup lang="ts">
const { data } = await useTenon().find("pages", {
  select: { title: true, path: true, parent: true },
  populate: false,
  sort: "custom",
});
const pages = computed(() => pageTree(data.value ?? []));
</script>

<template>
  <header>
    <nav aria-label="Main">
      <NuxtLink to="/"><strong>Home</strong></NuxtLink>
      <NuxtLink to="/#posts">Posts</NuxtLink>
      <PageMenu :pages="pages" />
      <a href="/admin">Admin</a>
    </nav>
    <LocaleSwitch />
  </header>
</template>

<style scoped>
nav {
  display: flex;
  gap: 1rem;
  flex-wrap: wrap;
}
</style>
