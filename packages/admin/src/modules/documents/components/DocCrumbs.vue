<script setup lang="ts">
import type { RouteLocationRaw } from "vue-router";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/components/ui/breadcrumb";

// `to`: the table the document came from, with its query. The text matches the pane title, so the collection name
// stays in place when a document opens.
defineProps<{ to: RouteLocationRaw; collection: string; title: string }>();
</script>

<template>
  <Breadcrumb data-testid="doc-breadcrumb" class="min-w-0 shrink">
    <BreadcrumbList class="flex-nowrap pl-1 text-[0.8rem] font-medium">
      <BreadcrumbItem class="shrink-0">
        <BreadcrumbLink as-child>
          <RouterLink :to="to" data-testid="doc-breadcrumb-back">{{ collection }}</RouterLink>
        </BreadcrumbLink>
      </BreadcrumbItem>
      <BreadcrumbSeparator />
      <BreadcrumbItem class="min-w-0">
        <BreadcrumbPage class="truncate font-medium">{{ title }}</BreadcrumbPage>
      </BreadcrumbItem>
    </BreadcrumbList>
  </Breadcrumb>
</template>
