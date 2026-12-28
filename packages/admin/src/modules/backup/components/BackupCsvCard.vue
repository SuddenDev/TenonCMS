<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import { schema, errorMessage } from "@/shared/api";
import { text } from "@/shared/i18n";
import { useLocale } from "@/shared/composables/useLocale";
import { allColumns } from "@/modules/documents/table/columns";
import { useCsvExport } from "@/modules/documents/table/composables/useCsvExport";
import { useCsvSeparator } from "@/shared/composables/useCsvSeparator";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/components/ui/native-select";

const { t } = useI18n();

// The media library has its own views and is part of the ZIP.
const collections = computed(() =>
  Object.entries(schema.value.collections ?? {}).filter(([name]) => name !== "media"),
);
const csvChoice = ref("");
const csvName = computed({
  get: () => csvChoice.value || collections.value[0]?.[0] || "",
  set: (name) => (csvChoice.value = name),
});
const separator = useCsvSeparator();
const { exportCsv, status: csvStatus } = useCsvExport();
const { locale } = useLocale();

async function downloadCsv() {
  const collection = schema.value.collections?.[csvName.value];
  if (!collection) return;

  try {
    await exportCsv({
      name: csvName.value,
      collection,
      columns: allColumns(collection),
      locale: collection.localized ? locale.value : undefined,
      separator: separator.value,
    });
  } catch (e) {
    toast.error(errorMessage(e));
  }
}
</script>

<template>
  <Card v-if="collections.length">
    <CardHeader>
      <CardTitle>{{ t("backup.csv.title") }}</CardTitle>
      <CardDescription>{{ t("backup.csv.text") }}</CardDescription>
    </CardHeader>
    <CardContent>
      <FieldGroup class="gap-6">
        <Field>
          <FieldLabel for="backup-csv-collection">{{ t("backup.csv.collection") }}</FieldLabel>
          <NativeSelect
            id="backup-csv-collection"
            v-model="csvName"
            class="w-full"
            data-testid="csv-collection"
          >
            <NativeSelectOption v-for="[name, c] in collections" :key="name" :value="name">
              {{ text(c.label) ?? name }}
            </NativeSelectOption>
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel for="backup-csv-separator">{{ t("table.separator") }}</FieldLabel>
          <Input
            id="backup-csv-separator"
            v-model="separator"
            maxlength="1"
            placeholder=","
            autocomplete="off"
            class="w-12 font-mono"
            data-testid="csv-separator"
            @focus="($event.target as HTMLInputElement).select()"
          />
          <FieldDescription>{{ t("table.separatorHint") }}</FieldDescription>
        </Field>
        <Button
          class="justify-self-start tabular-nums"
          :disabled="!!csvStatus"
          data-testid="csv-download"
          @click="downloadCsv"
        >
          <Icon v-if="csvStatus" name="loader-circle" class="animate-spin" />
          {{ csvStatus ?? t("backup.csv.action") }}
        </Button>
      </FieldGroup>
    </CardContent>
  </Card>
</template>
