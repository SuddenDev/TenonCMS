<script setup lang="ts">
const { data: posts } = await useAsyncData("latest-posts", () =>
  queryCollection("blog").order("date", "DESC").limit(3).all(),
);
</script>

<template>
  <section v-if="posts?.length" class="divide-default divide-y">
    <div class="flex flex-wrap items-end justify-between gap-6 px-4 py-12 sm:px-6 sm:pt-16 sm:pb-8">
      <h2 class="text-3xl font-medium lg:text-4xl">Latest updates</h2>
      <UButton
        label="All posts"
        to="/blog"
        color="neutral"
        size="lg"
        trailing-icon="i-lucide-chevron-right"
      />
    </div>

    <!-- The gap shows the background as hairlines between the posts. -->
    <ul class="bg-border grid gap-px lg:grid-cols-3">
      <li v-for="post in posts" :key="post.path" class="bg-default p-4 sm:p-6 lg:pb-24">
        <UBlogPost
          :to="post.path"
          :title="post.title"
          :date="post.date"
          :badge="post.category"
          :image="{ src: post.image, alt: '', format: 'webp', sizes: '100vw lg:400px' }"
          :ui="{ title: 'text-lg' }"
        />
      </li>
    </ul>
  </section>
</template>
