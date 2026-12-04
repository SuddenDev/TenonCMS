<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { Pane } from "@/shared";
import ContentMenu from "./ContentMenu.vue";

const { t } = useI18n();
</script>

<template>
  <Pane :title="t('nav.content')" storage-key="menu">
    <ContentMenu />
  </Pane>
</template>
