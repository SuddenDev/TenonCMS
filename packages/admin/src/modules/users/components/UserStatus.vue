<script setup lang="ts">
import { useI18n } from "vue-i18n";
import StatusDot from "@/shared/components/StatusDot.vue";
import type { Row } from "../status";

defineProps<{ status: Row["status"]; compact?: boolean }>();
const { t } = useI18n();
const tones = {
  active: "success",
  invited: "warning",
  expired: "danger",
  deactivated: "muted",
} as const;
</script>

<template>
  <StatusDot :label="t(`users.states.${status}`)" :tone="tones[status]" :compact="compact" />
</template>
