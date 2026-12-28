<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { schema } from "@/shared/api";
import BackupCsvCard from "../components/BackupCsvCard.vue";
import BackupDownloadCard from "../components/BackupDownloadCard.vue";
import BackupRestoreCard from "../components/BackupRestoreCard.vue";

const { t } = useI18n();
useHead({ title: () => t("nav.backup") });

const hasMedia = computed(() => !!schema.value.collections?.media);
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-4 p-4">
    <BackupDownloadCard :has-media="hasMedia" />
    <BackupCsvCard />
    <BackupRestoreCard :has-media="hasMedia" />
    <p class="text-muted-foreground text-sm">{{ t("backup.notIncluded") }}</p>
  </div>
</template>
