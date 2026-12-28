<script setup lang="ts">
import type { Job } from "@core/jobs/types";
import { useI18n } from "vue-i18n";
import type { Lock } from "@/shared/api";
import LockNotice from "@/modules/documents/components/LockNotice.vue";
import ScheduledNotice from "@/modules/documents/components/ScheduledNotice.vue";

// The head of a document's or global's form: what it is, its title, and why it cannot be edited now.
// `holder`: the other user who holds the edit lock. `lost`: they took it over from this user.
// `publishJob`: the scheduled publish of the active language.
// `editable`: the user MAY write the entry, so a read-only form has another reason.
// Slots: `error` sits under the title, the default slot under the description.
defineProps<{
  label: string;
  title: string;
  description?: string;
  holder: Lock["user"] | null;
  lost: boolean;
  publishJob?: Job;
  readOnly: boolean;
  editable: boolean;
}>();
const emit = defineEmits<{ takeover: []; schedule: [] }>();
const { t } = useI18n();
</script>

<template>
  <header
    class="mx-auto w-full max-w-2xl px-6 pt-10 pb-8 group-data-[expanded=true]/pane:max-w-none sm:px-8"
  >
    <p class="text-muted-foreground text-xs">{{ label }}</p>
    <h1 class="mt-2 text-3xl font-semibold tracking-tight">{{ title }}</h1>
    <slot name="error" />
    <LockNotice v-if="holder" :holder="holder" :lost="lost" @takeover="emit('takeover')" />
    <ScheduledNotice v-else-if="publishJob" :job="publishJob" @open="emit('schedule')" />
    <p v-else-if="readOnly" class="text-muted-foreground mt-2 text-sm">
      {{ t(editable ? "documents.readOnly" : "documents.noEdit") }}
    </p>
    <p v-if="description" class="text-muted-foreground mt-2 text-sm">{{ description }}</p>
    <slot />
  </header>
</template>
