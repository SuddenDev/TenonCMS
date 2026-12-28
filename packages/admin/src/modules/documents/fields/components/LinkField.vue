<script setup lang="ts">
import type { FieldProps } from "../types";
import FieldFrame from "./FieldFrame.vue";
import LinkInput from "./LinkInput.vue";

const props = defineProps<FieldProps<"link">>();
const model = defineModel<any>();
</script>

<template>
  <FieldFrame v-bind="props" v-slot="{ id, required, invalid }">
    <LinkInput
      :id="id"
      v-model="model"
      :invalid="invalid"
      :read-only="field.readOnly"
      :allowed="field.allowed"
    />
    <!-- Lets the browser's form check enforce `required`, which the combobox cannot. -->
    <input
      v-if="required && !model"
      value=""
      required
      tabindex="-1"
      aria-hidden="true"
      class="sr-only"
    />
  </FieldFrame>
</template>
