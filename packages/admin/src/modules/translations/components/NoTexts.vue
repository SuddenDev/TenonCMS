<script setup lang="ts">
import { Translation, useI18n } from "vue-i18n";

const { t } = useI18n();
</script>

<template>
  <div
    class="text-muted-foreground flex flex-1 flex-col items-center px-6 py-14 text-center text-sm"
    data-testid="translations-empty"
  >
    <p class="text-foreground font-medium">{{ t("translations.emptyTitle") }}</p>
    <p class="mt-1 max-w-sm">
      <Translation keypath="translations.emptyText">
        <template #file><code class="font-mono text-xs">tenon.config.ts</code></template>
      </Translation>
    </p>
  </div>
</template>
