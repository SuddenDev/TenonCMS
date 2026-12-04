<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { Job } from "../../../../../core/src/jobs/types";
import { schema } from "@/shared/api";
import { text } from "@/shared/i18n";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import { localeLabel } from "@/shared/locale";
import { ago, formatDateTime } from "@/shared/utils";
import Icon from "@/shared/components/Icon.vue";
import DataTable from "@/shared/components/data-table/DataTable.vue";
import { Button } from "@/shared/components/ui/button";
import { jobActions, jobAttempts, jobTargetLink, type JobAction } from "../jobs";
import JobDetails from "./JobDetails.vue";
import JobStatus from "./JobStatus.vue";

// `busy`: the id of the job an action runs for.
defineProps<{ jobs: Job[]; busy?: string }>();
const emit = defineEmits<{ action: [action: JobAction, job: Job] }>();
const { t, locale } = useI18n();
const { timeZone } = useTimeZone();

const columns = computed(() => [
  { key: "task", label: t("jobs.task") },
  { key: "target", label: t("jobs.target") },
  { key: "runAt", label: t("jobs.scheduledFor") },
  { key: "status", label: t("jobs.status") },
  { key: "attempts", label: t("jobs.attempts") },
  { key: "user", label: t("jobs.createdBy") },
  { key: "error", label: t("jobs.lastError") },
]);

const actions = {
  run: { label: "jobs.runNow", icon: "play" },
  retry: { label: "jobs.retry", icon: "rotate-ccw" },
  cancel: { label: "jobs.cancel", icon: "x" },
} as const;

const viewing = ref<Job>();
const detailsOpen = computed({
  get: () => !!viewing.value,
  set: (open) => !open && (viewing.value = undefined),
});

function targetLabel(job: Job) {
  const link = jobTargetLink(job, schema.value);
  if (!link) return undefined;
  const entry =
    link.kind === "global"
      ? schema.value.globals?.[link.name]
      : schema.value.collections?.[link.name];
  return { ...link, label: text(entry?.label) ?? link.name };
}
</script>

<template>
  <DataTable
    :columns="columns"
    :rows="jobs"
    clickable
    data-testid="jobs-table"
    @open="viewing = $event"
  >
    <template #cell-task="{ row }">
      <span class="font-mono text-xs">{{ row.task }}</span>
    </template>
    <template #cell-target="{ row }">
      <template v-if="targetLabel(row)">
        <RouterLink :to="targetLabel(row)!.to" class="underline-offset-2 hover:underline">
          {{ targetLabel(row)!.label }}
        </RouterLink>
        <span v-if="row.docId" class="text-muted-foreground ml-1 font-mono text-xs">
          {{ row.docId.slice(0, 8) }}
        </span>
        <span
          v-if="row.locale"
          class="bg-muted text-muted-foreground ml-1.5 rounded px-1.5 py-0.5 text-xs"
        >
          {{ localeLabel(row.locale) }}
        </span>
      </template>
      <span v-else class="text-muted-foreground">{{ row.target ?? "–" }}</span>
    </template>
    <template #cell-runAt="{ row }">
      {{ formatDateTime(row.runAt, locale, timeZone) }}
      <span class="text-muted-foreground ml-1 text-xs">{{ ago(row.runAt, locale) }}</span>
    </template>
    <template #cell-status="{ row }"><JobStatus :status="row.status" /></template>
    <template #cell-attempts="{ row }">
      <span class="tabular-nums">{{ jobAttempts(row) }}</span>
    </template>
    <template #cell-user="{ row }">
      <span :class="!row.user && 'text-muted-foreground'">{{
        row.user?.name || t("jobs.system")
      }}</span>
    </template>
    <template #cell-error="{ row }">
      <span class="text-destructive" :title="row.error ?? undefined">{{ row.error ?? "" }}</span>
    </template>
    <template #menu="{ row }">
      <div class="inline-flex items-center gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          :title="t('jobs.details')"
          @click="viewing = row"
        >
          <Icon name="eye" />
          <span class="max-md:sr-only">{{ t("jobs.details") }}</span>
        </Button>
        <Button
          v-for="action in jobActions(row)"
          :key="action"
          type="button"
          variant="ghost"
          size="xs"
          :class="action === 'cancel' && 'hover:text-destructive'"
          :title="t(actions[action].label)"
          :disabled="busy === row.id"
          @click="emit('action', action, row)"
        >
          <Icon :name="actions[action].icon" />
          <span class="max-md:sr-only">{{ t(actions[action].label) }}</span>
        </Button>
      </div>
    </template>
    <template #empty>
      <div class="flex flex-col items-center gap-2">
        <Icon name="inbox" class="text-xl" />
        {{ t("common.nothingYet") }}
      </div>
    </template>
  </DataTable>

  <JobDetails v-model:open="detailsOpen" :job="viewing" :target="viewing && targetLabel(viewing)" />
</template>
