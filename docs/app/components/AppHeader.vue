<script setup lang="ts">
import DocusAppHeader from "docus/app/components/app/AppHeader.vue";

const route = useRoute();
const { data: latest } = useAsyncData("latest-post", () =>
  queryCollection("blog").select("title", "path").order("date", "DESC").first(),
);

const darkSection = shallowRef<Element>();

/** Finds the full-width dark section that crosses the middle line of the header. */
function update() {
  const line = (document.querySelector("header")?.offsetHeight ?? 0) / 2;

  darkSection.value = [...document.querySelectorAll(".full-bleed")].find((section) => {
    const { top, bottom } = section.getBoundingClientRect();
    return top <= line && bottom > line;
  });
}

onMounted(() => {
  update();
  addEventListener("scroll", update, { passive: true });
});

onBeforeUnmount(() => removeEventListener("scroll", update));
</script>

<template>
  <!-- The id stores the close per post, so the banner returns with the next post. -->
  <UBanner
    v-if="latest && route.path !== latest.path"
    :id="latest.path"
    :title="latest.title"
    :to="latest.path"
    color="secondary"
    class="dark:bg-inverted dark:hover:bg-inverted/90"
    close
    :ui="{
      container: 'h-8',
    }"
  />
  <DocusAppHeader
    :class="{ dark: darkSection, 'dark-deep': darkSection?.classList.contains('dark-deep') }"
  />
</template>
