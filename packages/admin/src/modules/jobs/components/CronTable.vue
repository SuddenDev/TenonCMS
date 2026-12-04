<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { CronEntry } from "../../../../../core/src/jobs/types";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import { formatDateTime } from "@/shared/utils";
import DataTable from "@/shared/components/data-table/DataTable.vue";
import JobStatus from "./JobStatus.vue";

const props = defineProps<{ entries: CronEntry[] }>();
const { t, locale } = useI18n();
const { timeZone } = useTimeZone();

const columns = computed(() => [
  { key: "pattern", label: t("jobs.schedule") },
  { key: "task", label: t("jobs.task") },
  { key: "next", label: t("jobs.next") },
  { key: "last", label: t("jobs.last") },
]);
// A cron entry has no id: the schedule and the task name it.
const rows = computed(() => props.entries.map((e) => ({ ...e, id: `${e.pattern} ${e.task}` })));
</script>

<template>
  <DataTable :columns="columns" :rows="rows" data-testid="cron-table">
    <template #cell-pattern="{ row }">
      <span class="font-mono text-xs">{{ row.pattern }}</span>
    </template>
    <template #cell-task="{ row }">
      <span class="font-mono text-xs">{{ row.task }}</span>
    </template>
    <template #cell-next="{ row }">
      {{ row.next ? formatDateTime(row.next, locale, timeZone) : t("jobs.never") }}
    </template>
    <template #cell-last="{ row }">
      <template v-if="row.last">
        {{ formatDateTime(row.last.runAt, locale, timeZone) }}
        <JobStatus class="ml-1.5" :status="row.last.status" :title="row.last.error ?? undefined" />
      </template>
      <span v-else class="text-muted-foreground">{{ t("jobs.never") }}</span>
    </template>
    <template #empty>{{ t("common.nothingYet") }}</template>
  </DataTable>
</template>
