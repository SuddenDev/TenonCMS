<script setup lang="ts">
const title = "Blog";
const description = "Mostly release notes, articles and tutorials about Tenon.";
const allPosts = "All";

const { data: posts } = await useAsyncData("blog-posts", () =>
  queryCollection("blog").order("date", "DESC").all(),
);

const category = ref(allPosts);
const categories = computed(() => [...new Set(posts.value?.map((post) => post.category))]);
const tabs = computed(() =>
  [allPosts, ...categories.value].map((label) => ({ label, value: label })),
);
const visiblePosts = computed(() =>
  (posts.value ?? []).filter(
    (post) => category.value === allPosts || post.category === category.value,
  ),
);

useSeo({ title, description, type: "website" });
defineOgImage("Docs", { title, description });
</script>

<template>
  <UContainer class="min-h-screen pt-18 pb-32 sm:pt-32 sm:pb-48">
    <h1 class="text-[42px] lg:text-6xl">{{ title }}</h1>
    <p class="text-muted mt-2 lg:mt-3 lg:text-lg">{{ description }}</p>

    <!-- One category needs no filter. -->
    <UTabs
      v-if="categories.length > 1"
      v-model="category"
      :items="tabs"
      :content="false"
      variant="link"
      color="neutral"
      class="mt-10"
    />

    <!-- ponytail: every post on one page. Add pages at about 30 posts. -->
    <UBlogPosts class="mt-12 gap-y-16 lg:mt-16 lg:gap-y-16">
      <UBlogPost
        v-for="post in visiblePosts"
        :key="post.path"
        :to="post.path"
        :title="post.title"
        :description="post.description"
        :image="{ src: post.image, alt: '', format: 'webp', sizes: '100vw sm:50vw lg:400px' }"
      >
        <template #authors>
          <div class="text-muted flex flex-wrap items-center gap-2 text-sm">
            <UAvatar
              v-for="author in post.authors"
              :key="author.name"
              v-bind="author.avatar"
              :alt="author.name"
              size="2xs"
            />
            <span>{{ post.authors.map((author) => author.name).join(", ") }}</span>
            <span aria-hidden="true">·</span>
            <time :datetime="post.date">{{ formatPostDate(post.date) }}</time>
          </div>
        </template>
      </UBlogPost>
    </UBlogPosts>
  </UContainer>
</template>
