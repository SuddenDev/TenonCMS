<script setup lang="ts">
const calls = [
  { tool: "get_schema", result: "5 collections, 2 globals" },
  { tool: "create_document", result: "pages, draft" },
  { tool: "schedule_document", result: "publish, Monday 9:00" },
];
</script>

<template>
  <figure class="border-muted bg-muted space-y-5 rounded-md border p-4 text-sm/6 sm:p-5">
    <figcaption class="sr-only">An AI agent drafts a page and schedules it.</figcaption>

    <p class="bg-accented ms-auto w-fit max-w-[85%] rounded-lg rounded-br-xs px-3 py-2">
      Draft an About page from my notes and publish it on Monday at 9:00.
    </p>

    <ul class="space-y-1.5 font-mono">
      <li v-for="call in calls" :key="call.tool" class="flex gap-x-3">
        <span class="text-success" aria-hidden="true">✓</span>
        <span class="flex flex-wrap gap-x-3">
          <span>{{ call.tool }}</span>
          <span class="text-muted">{{ call.result }}</span>
        </span>
      </li>
    </ul>

    <p class="flex gap-3">
      <UIcon name="i-lucide-bot" class="text-primary mt-1 size-4 shrink-0" />
      <span>
        The draft is ready at <span class="text-primary font-mono">/about</span>. It goes live on
        Monday at 9:00.
      </span>
    </p>
  </figure>
</template>
