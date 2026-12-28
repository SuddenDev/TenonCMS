<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { useMediaQuery } from "@vueuse/core";
import { computed, provide, ref, shallowRef, watch, watchEffect } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import type { StoredTranslations } from "@core/translations/types";
import { client, schema, errorMessage } from "@/shared/api";
import { can } from "@/shared/access";
import { localeLabel } from "@/shared/locale";
import { Pane, PaneMenu, PaneMenuItem, PaneMenuLabel } from "@/shared/components/pane";
import { usePerspective } from "@/shared/composables/usePerspective";
import Icon from "@/shared/components/Icon.vue";
import { useLock } from "@/modules/documents/composables/useLock";
import NoTexts from "../components/NoTexts.vue";
import {
  STRUCTURE,
  TRANSLATIONS,
  firstPath,
  textsWhere,
  translationsKey,
  translationsPath,
  type Texts,
} from "../translations";

const { t, locale: uiLocale } = useI18n();
useHead({ title: () => t("nav.translations") });
const route = useRoute();
const router = useRouter();

const locales = computed(() => schema.value.localization?.locales ?? []);
const defaultLocale = computed(() => schema.value.localization?.defaultLocale);
// A site MAY have its own global named `translations`. Only the built-in one holds translations.
const texts = computed(() =>
  schema.value.localization?.translations ? schema.value.globals?.[TRANSLATIONS] : undefined,
);
const hasTexts = computed(
  () => !!texts.value && can(texts.value, "read") && Object.keys(texts.value.fields).length > 0,
);
const structure = computed(() => {
  const g = schema.value.globals?.[STRUCTURE];
  return g && can(g, "read") ? g : undefined;
});

const stored = shallowRef<StoredTranslations>();
const values = ref<Record<string, Texts>>({});
const loadError = ref("");
async function load() {
  try {
    const s = await client.getStoredTranslations();
    stored.value = s;
    values.value = Object.fromEntries(
      Object.entries(s.locales).map(([l, { data }]) => [l, structuredClone(data)]),
    );
    loadError.value = "";
  } catch (e) {
    loadError.value = errorMessage(e);
  }
}
function saved(locale: string, updatedAt: string) {
  const s = stored.value!;
  stored.value = {
    ...s,
    locales: { ...s.locales, [locale]: { ...s.locales[locale]!, updatedAt, hasDraft: true } },
  };
}
const published = usePerspective().perspective === "published";
const lock = useLock({
  claim: (takeover) => client.lockGlobal(TRANSLATIONS, { takeover }),
  release: () => client.unlockGlobal(TRANSLATIONS),
  active: () =>
    hasTexts.value &&
    can(texts.value, "update") &&
    !published &&
    locales.value.includes(String(route.params.locale)),
  onRegain: load,
});
provide(translationsKey, { stored, values, load, loadError, saved, lock });
watch(hasTexts, (on) => on && load(), { immediate: true });

const missing = (locale: string) =>
  stored.value
    ? textsWhere("missing", stored.value.defaults, values.value[locale], locale).size
    : 0;

// `/content/translations` opens the first language to translate. A phone shows one pane at a time, so it starts with the
// list of languages.
const wide = useMediaQuery("(width >= 40rem)");
watchEffect(() => {
  if (!wide.value || route.path !== translationsPath || !locales.value.length) return;
  const to = firstPath(hasTexts.value, !!structure.value, locales.value, defaultLocale.value);
  if (to) router.replace(to);
});
</script>

<template>
  <Pane :title="t('nav.translations')" storage-key="translations">
    <PaneMenu layout="compact">
      <PaneMenuLabel>{{ t("translations.texts") }}</PaneMenuLabel>
      <PaneMenuItem
        v-for="l in locales"
        :key="l"
        :to="hasTexts ? `${translationsPath}/${l}` : undefined"
        :disabled="!hasTexts"
        :label="localeLabel(l, uiLocale)"
        :active="route.params.locale === l"
        class="disabled:text-muted-foreground pl-2 disabled:cursor-not-allowed"
        :data-testid="`translations-locale-${l}`"
      >
        <template #end>
          <span v-if="missing(l)" class="text-warning mr-1.5 self-center text-xs">{{
            t("translations.missingCount", missing(l))
          }}</span>
          <Icon name="chevron-right" />
        </template>
      </PaneMenuItem>
      <template v-if="structure">
        <PaneMenuLabel>{{ t("translations.settings") }}</PaneMenuLabel>
        <PaneMenuItem
          :to="`${translationsPath}/structure`"
          icon="layers"
          :label="t('translations.contentStructure')"
          :active="route.path === `${translationsPath}/structure`"
        >
          <template #end><Icon name="chevron-right" /></template>
        </PaneMenuItem>
      </template>
    </PaneMenu>
    <NoTexts v-if="!wide && !hasTexts" />
  </Pane>
  <RouterView v-slot="{ Component }">
    <component :is="Component" v-if="Component" :key="route.path" />
    <NoTexts v-else-if="wide && !hasTexts && !structure" />
  </RouterView>
</template>
