<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { Pane, PaneMenu, PaneMenuItem, PaneMenuLabel } from "@/shared/components/pane";
import Icon from "@/shared/components/Icon.vue";
import { useSettings } from "@/shared/composables/useMenu";

const { t } = useI18n();
useHead({ title: () => t("nav.settings") });
const settings = useSettings();
const route = useRoute();
</script>

<template>
  <Pane :title="t('nav.settings')" storage-key="settings">
    <p v-if="!settings.length" class="text-muted-foreground p-3 text-sm">
      {{ t("settings.empty") }}
    </p>
    <PaneMenu layout="detailed">
      <template v-for="group in settings" :key="group.label">
        <PaneMenuLabel>{{ group.label }}</PaneMenuLabel>
        <PaneMenuItem
          v-for="item in group.items"
          :key="item.to"
          :to="item.to"
          :icon="item.icon"
          :subtitle="item.description"
          :label="item.label"
          :active="route.path === item.to"
        >
          <template #end><Icon name="chevron-right" /></template>
        </PaneMenuItem>
      </template>
    </PaneMenu>
  </Pane>
  <RouterView v-slot="{ Component }">
    <component :is="Component" v-if="Component" :key="String(route.params.name)" />
    <div
      v-else
      class="text-muted-foreground hidden flex-1 items-center justify-center text-sm sm:flex"
    >
      {{ t("settings.select") }}
    </div>
  </RouterView>
</template>
