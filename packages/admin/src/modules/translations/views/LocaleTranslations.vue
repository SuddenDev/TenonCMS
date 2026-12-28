<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, inject, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from "vue-router";
import { client, schema, type Fields, errorMessage } from "@/shared/api";
import { can } from "@/shared/access";
import { text } from "@/shared/i18n";
import { localeLabel } from "@/shared/locale";
import { Pane } from "@/shared/components/pane";
import { usePerspective } from "@/shared/composables/usePerspective";
import Icon from "@/shared/components/Icon.vue";
import { onLocaleFlush } from "@/shared/composables/useLocale";
import { useAutosave } from "@/modules/documents/composables/useAutosave";
import LockNotice from "@/modules/documents/components/LockNotice.vue";
import NotFound from "@/shared/components/NotFound.vue";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import NoTexts from "../components/NoTexts.vue";
import { TRANSLATIONS, matchesQuery, textOf, textsWhere, translationsKey } from "../translations";

type Filter = "all" | "missing" | "changed";

const { t, locale: uiLocale } = useI18n();
const state = inject(translationsKey)!;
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
onLocaleFlush(flush);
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
  Object.entries(global.value?.fields ?? {}).flatMap(([group, field]) => {
    const label = text(field.label) ?? group;
    const rows = Object.entries((field as { fields: Fields }).fields).flatMap(([key, f]) => {
      const own = textOf(defaults.value, texts.value, locale, group, key);
      const from =
        locale === defaultLocale.value
          ? (own.codeDefault ?? "")
          : textOf(
              defaults.value,
              state.values.value[defaultLocale.value],
              defaultLocale.value,
              group,
              key,
            ).value;
      const row = { key, id: `${group}.${key}`, label: text(f.label) ?? key, from, ...own };
      if (pinned.value && !pinned.value.has(row.id)) return [];
      return matchesQuery(query.value.trim(), [key, label, row.label, from, own.value])
        ? [row]
        : [];
    });
    if (!rows.length) return [];
    return [{ group, label, rows, missing: rows.filter((r) => r.missing).length }];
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
const busy = ref(false);
const error = ref("");
const discarding = ref(false);

async function run(action: () => Promise<unknown>) {
  busy.value = true;
  error.value = "";
  try {
    await autosave.flush();
    if (autosave.error.value) return;
    await action();
    await state.load();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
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
          <Collapsible
            v-for="g in groups"
            :key="g.group"
            v-slot="{ open }"
            as="section"
            :aria-label="g.label"
            class="border-border bg-card overflow-hidden rounded-xl border"
            :open="!closed[g.group]"
            @update:open="(o: boolean) => (closed = { ...closed, [g.group]: !o })"
          >
            <h3>
              <CollapsibleTrigger
                class="bg-muted/50 flex min-h-10 w-full items-center gap-2 px-3 text-left text-base font-semibold md:text-sm dark:bg-transparent"
                :data-testid="`translations-group-${g.group}`"
              >
                <Icon
                  name="chevron-right"
                  class="text-muted-foreground transition-transform"
                  :class="{ 'rotate-90': open }"
                />
                {{ g.label }}
                <span class="text-muted-foreground font-normal">{{ g.rows.length }}</span>
                <span v-if="g.missing" class="text-warning ml-auto text-sm font-normal md:text-xs">
                  {{ t("translations.missingCount", g.missing) }}
                </span>
              </CollapsibleTrigger>
            </h3>
            <CollapsibleContent class="dark:bg-muted/50">
              <div
                v-for="r in g.rows"
                :key="r.key"
                class="border-border grid grid-cols-[minmax(0,1fr)_2rem] items-center gap-x-2 gap-y-2 border-t p-3 sm:grid-cols-[minmax(0,36%)_minmax(0,1fr)_2rem] sm:py-2.5 sm:pr-2 sm:pl-4"
                :data-testid="`translations-row-${r.id}`"
              >
                <div class="min-w-0">
                  <div class="text-base break-words md:text-sm">{{ r.from }}</div>
                  <div class="text-muted-foreground text-sm md:text-xs">{{ r.label }}</div>
                </div>
                <Textarea
                  rows="1"
                  class="min-h-9 resize-none py-1.5 max-sm:order-last max-sm:col-span-2"
                  :class="{ 'bg-warning/10 dark:bg-warning/15': r.missing }"
                  :model-value="r.value"
                  :placeholder="r.codeDefault ?? t('translations.translateTo', { language })"
                  :aria-label="`${g.label}, ${r.label}, ${language}`"
                  :readonly="readOnly"
                  :data-testid="`translations-text-${r.id}`"
                  @update:model-value="(v) => set(g.group, r.key, String(v))"
                />
                <div v-if="!readOnly" class="max-sm:-mr-2">
                  <Tooltip v-if="r.missing">
                    <TooltipTrigger as-child>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        :aria-label="t('translations.copy', { language: defaultLanguage })"
                        :data-testid="`translations-copy-${r.id}`"
                        @click="set(g.group, r.key, r.from)"
                      >
                        <Icon name="copy" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      {{ t("translations.copy", { language: defaultLanguage }) }}
                    </TooltipContent>
                  </Tooltip>
                  <Tooltip v-else-if="r.changed && r.codeDefault">
                    <TooltipTrigger as-child>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        :aria-label="t('translations.reset')"
                        :data-testid="`translations-reset-${r.id}`"
                        @click="set(g.group, r.key, null)"
                      >
                        <Icon name="rotate-ccw" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{{ t("translations.reset") }}</TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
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
      <AlertDialog v-model:open="discarding">
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{{ t("locales.discardTitle") }}</AlertDialogTitle>
            <AlertDialogDescription>{{
              t("locales.discardDrafts", { names: draftNames }, drafted.length)
            }}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
            <AlertDialogAction data-testid="translations-discard-confirm" @click="discard">
              {{ t("locales.discard") }}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </template>
  </Pane>
</template>
