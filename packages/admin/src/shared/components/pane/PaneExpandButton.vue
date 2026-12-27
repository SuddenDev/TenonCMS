<script setup lang="ts">
import { inject } from "vue";
import { useI18n } from "vue-i18n";
import { paneExpansionKey } from "@/shared/composables/usePanes";
import { Button } from "../ui/button";
import Icon from "../Icon.vue";
import WithTooltip from "../WithTooltip.vue";

// Renders nothing outside a pane and while the panes are stacked.
const pane = inject(paneExpansionKey, undefined);
const { t } = useI18n();
</script>
<template>
  <WithTooltip
    v-if="pane && !pane.stacked.value"
    :label="t(pane.expanded.value ? 'pane.restore' : 'pane.maximize')"
  >
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      :aria-expanded="pane.expanded.value"
      :aria-label="t(pane.expanded.value ? 'pane.restore' : 'pane.maximize')"
      @click="pane.toggleExpand"
    >
      <Icon
        :key="String(pane.expanded.value)"
        :name="pane.expanded.value ? 'minimize-2' : 'maximize-2'"
      />
    </Button>
  </WithTooltip>
</template>
