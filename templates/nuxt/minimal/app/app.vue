<script setup lang="ts">
// The site title from Settings in the admin. The rest of the page is static.
const { data: general } = await useTenon().getGlobal("general");
const title = computed(() => general.value?.title);
useHead({ title: () => title.value || "Welcome to Tenon" });
</script>

<template>
  <main class="wrap hero">
    <code class="chip">{{ title || "Untitled site" }}</code>
    <h1>Welcome to Tenon</h1>
    <p class="intro">
      A blank start: one static page and no collections. The name above is the site title. Change it
      under Settings in the admin and reload.
    </p>
    <div class="actions">
      <a class="button" href="/admin">Open the admin</a>
      <a href="https://tenoncms.com/docs">Read the docs</a>
    </div>
    <p class="hint">Edit <code class="chip">app/app.vue</code> and save to see this page change.</p>
  </main>
</template>
