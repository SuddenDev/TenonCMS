<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import { client, errorMessage } from "@/shared/api";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { FieldGroup } from "@/shared/components/ui/field";
import { Switch } from "@/shared/components/ui/switch";
import { Label } from "@/shared/components/ui/label";

const props = defineProps<{ hasMedia: boolean }>();
const { t } = useI18n();

const withMedia = ref(true);
const exporting = ref(false);

async function download() {
  exporting.value = true;
  try {
    window.location.assign(await client.exportLink({ media: props.hasMedia && withMedia.value }));
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t("backup.download") }}</CardTitle>
      <CardDescription>{{ t("backup.downloadText") }}</CardDescription>
    </CardHeader>
    <CardContent>
      <FieldGroup class="gap-6">
        <Label v-if="hasMedia" class="leading-5 font-normal">
          <Switch v-model="withMedia" />
          {{ t("backup.includeMedia") }}
        </Label>
        <Button class="justify-self-start" :disabled="exporting" @click="download">
          <Icon v-if="exporting" name="loader-circle" class="animate-spin" />
          {{ t(exporting ? "backup.preparing" : "backup.downloadAction") }}
        </Button>
      </FieldGroup>
    </CardContent>
  </Card>
</template>
