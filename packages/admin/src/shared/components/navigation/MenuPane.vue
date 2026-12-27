<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { Pane } from "@/shared/components/pane";
import ContentMenu from "./ContentMenu.vue";

const { t } = useI18n();
const version = [`v${__TENON_VERSION__}`, __TENON_COMMIT__].filter(Boolean).join(" · ");
</script>

<template>
  <Pane :title="t('nav.content')" storage-key="menu">
    <ContentMenu />
    <template #footer>
      <p
        class="text-muted-foreground shrink-0 px-4 py-2 font-mono text-[0.65rem]"
        title="tenoncms"
        data-testid="tenon-version"
      >
        {{ version }}
      </p>
    </template>
  </Pane>
</template>
