<script setup lang="ts">
const route = useRoute();

const { data: post } = await useAsyncData(`blog-${route.path}`, () =>
  queryCollection("blog").path(route.path).first(),
);

if (!post.value) {
  throw createError({ statusCode: 404, statusMessage: "Page not found", fatal: true });
}

const title = post.value.seo?.title || post.value.title;
const description = post.value.seo?.description || post.value.description;
const outline = computed(() => post.value?.body?.toc?.links ?? []);

useSeo({ title, description, type: "article", publishedAt: post.value.date });
defineOgImage("Docs", {
  headline: "Blog",
  title: formatOgTitle(title),
  description: formatOgDescription(title, description),
});
</script>

<template>
  <UContainer
    v-if="post"
    class="flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-x-8 xl:grid-cols-[14rem_minmax(0,1fr)_14rem]"
  >
    <article class="mx-auto w-full max-w-[80ch] pb-24 sm:pb-48 xl:col-start-2">
      <header class="flex flex-col items-start gap-7 pt-12 pb-10 sm:pt-16 sm:pb-14">
        <NuxtLink to="/blog" class="text-muted hover:text-default text-sm hover:underline">
          ← All posts
        </NuxtLink>
        <h1 class="text-highlighted text-4xl font-medium tracking-tight text-balance sm:text-5xl">
          {{ post.title }}
        </h1>
      </header>

      <NuxtImg
        :src="post.image"
        alt=""
        format="webp"
        sizes="100vw lg:820px"
        loading="eager"
        fetchpriority="high"
        class="bg-elevated ring-default aspect-video w-full rounded-md object-cover object-top ring"
      />

      <div class="border-default mt-12 flex flex-wrap items-center gap-x-4 gap-y-3 border-t pt-8">
        <time :datetime="post.date" class="text-muted font-mono text-sm">
          {{ formatPostDate(post.date) }}
        </time>
        <UBadge :label="post.category" color="neutral" variant="subtle" />
        <UUser
          v-for="author in post.authors"
          :key="author.name"
          v-bind="author"
          size="sm"
          class="ms-auto"
        />
      </div>

      <ContentRenderer :value="post" class="mt-8 text-lg" />
    </article>

    <UContentToc
      v-if="outline.length"
      :links="outline"
      highlight
      highlight-variant="circuit"
      class="order-first lg:top-[calc(var(--ui-header-height)+5.25rem)] lg:order-last lg:max-h-[calc(100vh-var(--ui-header-height)-5.25rem)]"
    />
  </UContainer>
</template>
