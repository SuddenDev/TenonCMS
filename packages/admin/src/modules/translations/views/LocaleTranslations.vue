<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from "vue-router";
import { client, schema, errorMessage } from "@/shared/api";
import { can } from "@/shared/access";
import { localeLabel } from "@/shared/locale";
import { Pane } from "@/shared/components/pane";
import { usePerspective } from "@/shared/composables/usePerspective";
import Icon from "@/shared/components/Icon.vue";
import { registerPendingEdit } from "@/shared/composables/usePendingEdits";
import { useAutosave } from "@/modules/documents/composables/useAutosave";
import LockNotice from "@/modules/documents/components/LockNotice.vue";
import NotFound from "@/shared/components/NotFound.vue";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import ConfirmDialog from "@/shared/components/ConfirmDialog.vue";
import NoTexts from "../components/NoTexts.vue";
import TranslationGroup from "../components/TranslationGroup.vue";
import { TRANSLATIONS, textsWhere, injectTranslations, translationGroups } from "../translations";
import { useBusy } from "@/shared/composables/useBusy";

type Filter = "all" | "missing" | "changed";

const { t, locale: uiLocale } = useI18n();
const state = injectTranslations();
const locale = String(useRoute().params.locale);
const locales = computed(() => schema.value.localization?.locales ?? []);
const defaultLocale = computed(() => schema.value.localization?.defaultLocale ?? "");
const global = computed(() =>
  schema.value.localization?.translations ? schema.value.globals?.[TRANSLATIONS] : undefined,
);
const hasTexts = computed(() => !!global.value && Object.keys(global.value.fields).length > 0);
const language = computed(() => localeLabel(locale, uiLocale.value));
const defaultLanguage = computed(() => localeLabel(defaultLocale.value, uiLocale.value));
useHead({ title: () => t("translations.textsIn", { language: language.value }) });

// The Published view shows the live texts, and a user without the `update` rule only reads them.
const editable = computed(() => can(global.value, "update"));
const published = usePerspective().perspective === "published";
const { lock, loadError } = state;
const readOnly = computed(() => !editable.value || published || !!lock.holder.value);

const defaults = computed(() => state.stored.value?.defaults ?? {});
const texts = computed(() => state.values.value[locale]);

const autosave = useAutosave(async () => {
  const updatedAt = state.stored.value?.locales[locale]?.updatedAt ?? undefined;
  const saved = await client.setGlobalDraft(TRANSLATIONS, texts.value as never, {
    locale,
    updatedAt,
  });
  state.saved(locale, saved.updatedAt as string);
});
async function flush() {
  await autosave.flush();
  return !autosave.pending.value;
}
// A switch between Drafts and Published reloads the page, so no route guard runs for it.
registerPendingEdit(flush);
// Another language or page opens once the last edit is saved. After a failed save it asks first.
const leave = async () => (await flush()) || confirm(t("common.unsaved"));
onBeforeRouteUpdate(leave);
onBeforeRouteLeave(leave);

function set(group: string, key: string, value: string | null) {
  texts.value![group]![key] = value;
  autosave.schedule();
}

// The rows of a filter are fixed when it is picked, so a row stays while its text is typed.
const filter = ref<Filter>("all");
const pinned = ref<Set<string>>();
const query = ref("");
// Folded groups. Filter and search open all of them.
const closed = ref<Record<string, boolean>>({});
function pick(value: Filter) {
  filter.value = value;
  pinned.value =
    value === "all" ? undefined : textsWhere(value, defaults.value, texts.value, locale);
  closed.value = {};
}
watch(query, () => (closed.value = {}));
const counts = computed(() => ({
  missing: textsWhere("missing", defaults.value, texts.value, locale).size,
  changed: textsWhere("changed", defaults.value, texts.value, locale).size,
}));

const groups = computed(() =>
  translationGroups({
    fields: global.value?.fields ?? {},
    defaults: defaults.value,
    values: state.values.value,
    locale,
    defaultLocale: defaultLocale.value,
    pinned: pinned.value,
    query: query.value,
  }),
);
const allClosed = computed(
  () => groups.value.length > 0 && groups.value.every((g) => closed.value[g.group]),
);
function toggleAll() {
  closed.value = allClosed.value
    ? {}
    : Object.fromEntries(groups.value.map((g) => [g.group, true]));
}

// The footer names every language with a draft: one Publish covers all of them.
const drafted = computed(() =>
  locales.value.filter((l) => state.stored.value?.locales[l]?.hasDraft),
);
const draftNames = computed(() =>
  new Intl.ListFormat(uiLocale.value, { type: "conjunction" }).format(
    drafted.value.map((l) => localeLabel(l, uiLocale.value)),
  ),
);
const { busy, error, run: runOne } = useBusy();
const discarding = ref(false);

const run = (action: () => Promise<unknown>) =>
  runOne(async () => {
    await autosave.flush();
    if (autosave.error.value) return;
    await action();
    await state.load();
  });
const publish = () => run(() => client.publishGlobal(TRANSLATIONS, { all: true }));
const discard = () => run(() => client.discardGlobal(TRANSLATIONS, { all: true }));
</script>

<template>
  <NotFound v-if="!locales.includes(locale)" />
  <NoTexts v-else-if="!hasTexts" class="max-sm:hidden" />
  <Pane
    v-else
    :title="t('translations.textsIn', { language })"
    :min="448"
    grow
    :collapsible="false"
  >
    <div class="flex min-h-full flex-col">
      <div
        class="border-border bg-background sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b px-2 py-2 sm:px-3 sm:py-1.5"
      >
        <ToggleGroup
          type="single"
          variant="outline"
          :aria-label="t('translations.filter')"
          :model-value="filter"
          @update:model-value="(v) => v && pick(v as Filter)"
        >
          <ToggleGroupItem
            v-for="f in ['all', 'missing', 'changed'] as const"
            :key="f"
            :value="f"
            :data-testid="`translations-filter-${f}`"
          >
            {{ t(`translations.${f}`) }}
            <span v-if="f !== 'all' && counts[f]" class="text-muted-foreground tabular-nums">{{
              counts[f]
            }}</span>
          </ToggleGroupItem>
        </ToggleGroup>
        <Button
          v-if="groups.length > 1"
          type="button"
          variant="ghost"
          class="ml-auto font-normal! sm:text-sm"
          data-testid="translations-toggle-all"
          @click="toggleAll"
        >
          {{ allClosed ? t("items.expandAll") : t("items.collapseAll") }}
        </Button>
        <div class="relative w-full sm:w-auto" :class="{ 'ml-auto': groups.length < 2 }">
          <Icon
            name="search"
            class="text-muted-foreground pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-sm"
          />
          <Input
            v-model="query"
            type="search"
            data-testid="translations-search"
            :aria-label="t('translations.search')"
            :placeholder="t('translations.search')"
            class="pl-7 sm:h-7 sm:w-52 md:text-[13px]"
          />
        </div>
      </div>

      <div class="flex-1 px-3 pt-4 pb-12 sm:px-6 sm:pt-6 sm:pb-12">
        <LockNotice
          v-if="lock.holder.value"
          class="mb-4"
          :holder="lock.holder.value"
          :lost="lock.lost.value"
          @takeover="lock.takeOver"
        />
        <p
          v-else-if="readOnly"
          class="text-muted-foreground mb-4 text-sm"
          data-testid="translations-read-only"
        >
          {{ t(editable ? "documents.readOnly" : "documents.noEdit") }}
        </p>

        <p
          v-if="loadError"
          class="text-destructive mb-4 text-sm"
          role="alert"
          data-testid="translations-load-error"
        >
          {{ loadError }}
        </p>
        <div v-if="state.stored.value" class="flex flex-col gap-4 sm:gap-4">
          <TranslationGroup
            v-for="g in groups"
            :key="g.group"
            :group="g"
            :open="!closed[g.group]"
            :read-only="readOnly"
            :language="language"
            :default-language="defaultLanguage"
            @update:open="(o) => (closed = { ...closed, [g.group]: !o })"
            @set="(key, value) => set(g.group, key, value)"
          />
          <p v-if="!groups.length" class="text-muted-foreground p-8 text-center text-sm">
            {{ t("translations.noMatch") }}
          </p>
        </div>
      </div>
    </div>

    <template #footer>
      <footer
        class="bg-background border-border flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-4 py-3"
      >
        <span
          class="text-xs"
          :class="error || autosave.error.value ? 'text-destructive' : 'text-muted-foreground'"
          role="status"
          data-testid="translations-status"
        >
          <template v-if="error">{{ error }}</template>
          <template v-else-if="autosave.error.value">{{
            errorMessage(autosave.error.value)
          }}</template>
          <template v-else-if="autosave.saving.value">{{ t("documents.saving") }}</template>
          <template v-else-if="drafted.length">{{
            t("translations.draftSaved", { languages: draftNames })
          }}</template>
          <template v-else>{{ t("documents.noDraft") }}</template>
        </span>
        <div v-if="!readOnly" class="ml-auto flex flex-wrap items-center gap-2">
          <Button
            v-if="drafted.length"
            type="button"
            variant="ghost"
            size="sm"
            :disabled="busy"
            data-testid="translations-discard"
            @click="discarding = true"
          >
            {{ t("locales.discard") }}
          </Button>
          <Button
            type="button"
            size="sm"
            :disabled="busy || !drafted.length"
            data-testid="translations-publish"
            @click="publish"
          >
            {{ t("documents.publish") }}
          </Button>
        </div>
      </footer>
      <ConfirmDialog
        v-model:open="discarding"
        :title="t('locales.discardTitle')"
        :text="t('locales.discardDrafts', { names: draftNames }, drafted.length)"
        :action="t('locales.discard')"
        test-id="translations-discard-confirm"
        @confirm="discard"
      />
    </template>
  </Pane>
</template>
