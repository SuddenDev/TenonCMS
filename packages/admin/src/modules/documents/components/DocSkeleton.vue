<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { Skeleton } from "@/shared/components/ui/skeleton";

const { t } = useI18n();
</script>

<template>
  <div
    role="status"
    :aria-label="t('common.loading')"
    data-testid="doc-skeleton"
    class="flex min-h-full flex-col"
  >
    <div
      class="mx-auto w-full max-w-2xl px-6 pt-10 pb-8 group-data-[expanded=true]/pane:max-w-none sm:px-8"
    >
      <Skeleton class="h-3 w-20" />
      <Skeleton class="mt-3 h-8 w-2/3" />
    </div>
    <div class="flex min-h-full flex-1 flex-col">
      <div
        class="mx-auto flex w-full max-w-2xl flex-col px-6 pb-12 group-data-[expanded=true]/pane:max-w-none sm:px-8"
      >
        <div class="flex min-w-0 flex-col gap-8">
          <Skeleton class="h-12 w-2/5" />
          <div class="flex min-w-0 flex-1 flex-col gap-8 py-5">
            <div v-for="n in 3" :key="n" class="flex flex-col gap-2">
              <Skeleton class="h-3 w-24" />
              <Skeleton class="h-9" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
