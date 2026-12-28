<script setup lang="ts">
import { useI18n } from "vue-i18n";
import StatusDot from "@/shared/components/StatusDot.vue";
import type { keyStatus } from "../api-keys";

defineProps<{ status: ReturnType<typeof keyStatus>; compact?: boolean }>();
const { t } = useI18n();
const tones = { active: "success", expired: "warning", revoked: "muted" } as const;
</script>

<template>
  <StatusDot :label="t(`apiKeys.states.${status}`)" :tone="tones[status]" :compact="compact" />
</template>
