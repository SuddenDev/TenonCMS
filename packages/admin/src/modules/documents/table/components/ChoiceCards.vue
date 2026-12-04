<script setup lang="ts" generic="T extends string">
import { FieldLegend, FieldSet } from "@/shared/components/ui/field";
import { Label } from "@/shared/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/components/ui/radio-group";

// One card for each option, side by side. The radio of an option has the test id `<name>-<value>`.
defineProps<{
  legend: string;
  name: string;
  options: readonly { value: T; label: string; hint: string }[];
}>();
const model = defineModel<T>({ required: true });
</script>

<template>
  <FieldSet>
    <FieldLegend variant="label">{{ legend }}</FieldLegend>
    <RadioGroup
      v-model="model"
      :style="{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }"
    >
      <Label
        v-for="option in options"
        :key="option.value"
        class="border-border hover:bg-muted/50 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-muted/60 cursor-pointer flex-col items-start gap-1.5 rounded-lg border p-3 font-normal transition-colors"
      >
        <span class="flex items-center gap-2 font-medium">
          <RadioGroupItem :value="option.value" :data-testid="`${name}-${option.value}`" />
          {{ option.label }}
        </span>
        <span class="text-muted-foreground text-xs leading-snug">{{ option.hint }}</span>
      </Label>
    </RadioGroup>
  </FieldSet>
</template>
