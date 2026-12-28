<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { schema } from "@/shared/api";
import type { LinkKind } from "@core/links/config/types";
import MediaPicker from "@/modules/media/components/MediaPicker.vue";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Switch } from "@/shared/components/ui/switch";
import { Label } from "@/shared/components/ui/label";
import LinkSearch from "./LinkSearch.vue";
import LinkValue from "./LinkValue.vue";

// Edits one link: the chosen link, or the search, the file picker and the URL entry that choose one.
const props = defineProps<{
  id?: string;
  invalid?: boolean;
  readOnly?: boolean;
  /** The kinds the link MAY point to. `undefined` allows every kind. */
  allowed?: readonly LinkKind[];
}>();
const model = defineModel<any>();
const { t } = useI18n();

const allows = computed(() => {
  const allowed = props.allowed;
  const on = (kind: "internal" | "external" | "file") => !allowed || allowed.includes(kind);
  return {
    internal: on("internal"),
    external: on("external"),
    file: on("file") && !!schema.value.media,
  };
});
const picking = ref(false);

const target = () => (model.value?.target ? { target: model.value.target } : {});

function pickFile(ids: string[]) {
  const id = ids.at(-1);
  if (id) model.value = { reference: { collection: "media", id }, ...target() };
}

function setNewTab(on: boolean) {
  const { target: _, ...rest } = model.value;
  model.value = on ? { ...rest, target: "_blank" } : rest;
}
</script>

<template>
  <div class="group/field flex flex-col gap-3">
    <LinkValue v-if="model" :id="id" v-model="model" :invalid="invalid" :read-only="readOnly" />
    <Button
      v-else-if="!allows.internal && !allows.external"
      :id="id"
      type="button"
      variant="outline"
      class="self-start"
      :disabled="readOnly"
      @click="picking = true"
    >
      <Icon name="paperclip" />{{ t("media.chooseFile") }}
    </Button>
    <LinkSearch
      v-else
      :id="id"
      :invalid="invalid"
      :read-only="readOnly"
      :allows="allows"
      @select="(link) => (model = { ...link, ...target() })"
      @file="picking = true"
    />
    <MediaPicker
      v-if="allows.file"
      v-model:open="picking"
      :field="{ type: 'file' }"
      :selected="model?.reference?.collection === 'media' ? [model.reference.id] : []"
      @select="pickFile"
    />
    <Label class="leading-5 font-normal">
      <Switch
        size="sm"
        :model-value="model?.target === '_blank'"
        :disabled="!model || readOnly"
        @update:model-value="setNewTab"
      />
      {{ t("links.newTab") }}
    </Label>
  </div>
</template>
