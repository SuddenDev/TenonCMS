<script setup lang="ts">
import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";
import { useRelationTargets } from "@/modules/documents/fields/composables/useRelationTargets";
import { useParentMove } from "@/modules/documents/levels/composables/useParentMove";
import { openRefKey } from "@/modules/documents/context";
import type { FieldProps } from "../types";
import FieldFrame from "./FieldFrame.vue";
import ChoiceInput from "./ChoiceInput.vue";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/shared/components/ui/tooltip";

const props = defineProps<FieldProps<"relation">>();
const model = defineModel<any>();
const { t } = useI18n();
const { docs, title } = useRelationTargets(props.field.collection);
const options = computed(() => docs.value.map((doc) => ({ value: doc.id, label: title(doc) })));
const openRef = inject(openRefKey, undefined);
const optionLabel = (v: string) => options.value.find((o) => o.value === v)?.label ?? v;
const move = useParentMove(() => ({ name: props.name, path: props.path }));
async function setOne(value: unknown) {
  const label = (v: unknown) => (typeof v === "string" && v ? optionLabel(v) : undefined);
  if (
    !(await move.confirmMove(model.value, value as string, {
      from: label(model.value),
      to: label(value),
    }))
  )
    return;
  model.value = value;
}
</script>

<template>
  <FieldFrame v-bind="props" v-slot="{ id, required, invalid }">
    <div v-if="field.many" class="flex flex-col gap-2">
      <ChoiceInput
        :id="id"
        v-model="model"
        many
        :options="options"
        :disabled="field.readOnly"
        :invalid="invalid"
      />
      <div v-if="openRef && model?.length" class="flex flex-wrap gap-1">
        <Button
          v-for="v in model"
          :key="v"
          type="button"
          variant="outline"
          size="xs"
          @click="openRef(field.collection, v)"
        >
          {{ optionLabel(v) }}<Icon name="arrow-up-right" />
        </Button>
      </div>
    </div>
    <ChoiceInput
      v-else
      :id="id"
      :model-value="model"
      :options="options"
      :required="required"
      :disabled="field.readOnly"
      :invalid="invalid"
      @update:model-value="setOne"
    >
      <Tooltip v-if="openRef && model">
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="outline"
            size="icon"
            @click="openRef(field.collection, model)"
          >
            <Icon name="arrow-up-right" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          <p>{{ t("common.open") }}</p>
        </TooltipContent>
      </Tooltip>
    </ChoiceInput>
  </FieldFrame>
</template>
