<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { client, schema, errorMessage } from "@/shared/api";
import { can } from "@/shared/access";
import { text } from "@/shared/i18n";
import { Pane } from "@/shared/components/pane";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import ApplyStructure from "../components/ApplyStructure.vue";
import { STRUCTURE } from "../translations";

const { t } = useI18n();
useHead({ title: () => t("translations.contentStructure") });

// One switch per collection or global with lists. The global has no drafts, so a switch saves at once.
const global = computed(() => schema.value.globals?.[STRUCTURE]);
const editable = computed(() => can(global.value, "update"));
const rows = computed(() =>
  Object.entries(global.value?.fields ?? {}).map(([name, field]) => ({
    name,
    label: text(field.label) ?? name,
    codeDefault: (field as { default?: boolean }).default ?? true,
    collection: !!schema.value.collections?.[name],
  })),
);

const values = ref<Record<string, unknown>>({});
const error = ref("");
const busy = ref("");
client.getGlobal(STRUCTURE, { populate: false }).then(
  (d) => (values.value = d),
  (e) => (error.value = errorMessage(e)),
);
const same = (row: (typeof rows.value)[number]) =>
  typeof values.value[row.name] === "boolean" ? values.value[row.name] : row.codeDefault;

async function set(name: string, value: boolean) {
  const before = values.value[name];
  values.value = { ...values.value, [name]: value };
  busy.value = name;
  error.value = "";
  try {
    await client.setGlobal(STRUCTURE, { [name]: value });
  } catch (e) {
    values.value = { ...values.value, [name]: before };
    error.value = errorMessage(e);
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <Pane :title="t('translations.contentStructure')" :min="448" grow :collapsible="false">
    <div class="px-2 pt-2 pb-6 sm:px-6 sm:pt-6 sm:pb-10">
      <p class="text-muted-foreground mb-4 max-w-2xl text-sm max-sm:px-1 max-sm:pt-1">
        {{ t("translations.structureIntro") }}
      </p>
      <p v-if="!editable" class="text-muted-foreground mb-4 text-sm">{{ t("documents.noEdit") }}</p>
      <p v-if="error" class="text-destructive mb-4 text-sm" role="alert">{{ error }}</p>
      <p v-if="!rows.length" class="text-muted-foreground text-sm">
        {{ t("translations.noStructure") }}
      </p>
      <div v-else class="border-border bg-card overflow-x-auto rounded-xl border">
        <table class="w-full text-sm max-sm:block sm:min-w-[34rem]">
          <thead class="max-sm:sr-only">
            <tr class="text-muted-foreground border-border border-b text-left text-xs">
              <th scope="col" class="h-9 px-3 font-normal">{{ t("translations.content") }}</th>
              <th scope="col" class="h-9 px-3 font-normal">
                {{ t("translations.structureAcross") }}
              </th>
              <th scope="col" class="h-9 px-3 font-normal">{{ t("structure.applyTitle") }}</th>
            </tr>
          </thead>
          <tbody class="max-sm:block">
            <tr
              v-for="row in rows"
              :key="row.name"
              class="border-border border-b last:border-b-0 max-sm:grid max-sm:gap-2 max-sm:p-3"
              :data-testid="`structure-row-${row.name}`"
            >
              <th scope="row" class="text-left text-base font-medium sm:px-3 sm:py-2.5 md:text-sm">
                {{ row.label }}
              </th>
              <td class="sm:px-3 sm:py-2.5">
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  :aria-label="t('translations.structureAcross')"
                  :model-value="same(row) ? 'same' : 'separate'"
                  :disabled="!editable || busy === row.name"
                  @update:model-value="(v) => v && set(row.name, v === 'same')"
                >
                  <ToggleGroupItem value="same">{{ t("structure.same") }}</ToggleGroupItem>
                  <ToggleGroupItem value="separate">{{ t("structure.separate") }}</ToggleGroupItem>
                </ToggleGroup>
              </td>
              <td class="sm:px-3 sm:py-2.5">
                <ApplyStructure
                  v-if="row.collection"
                  :name="row.name"
                  :label="row.label"
                  :disabled="!editable"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p
        v-if="rows.some((r) => r.collection)"
        class="text-muted-foreground mt-3 text-sm max-sm:px-1"
      >
        {{ t("structure.applyText") }}
      </p>
    </div>
  </Pane>
</template>
