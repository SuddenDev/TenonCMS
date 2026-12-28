<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import { errorMessage } from "@/shared/api";
import { useCopy } from "@/shared/composables/useCopy";
import Icon from "./Icon.vue";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";

// A value to pass on by hand, e.g. a secret that is shown once or an invite link. The default slot is the
// description. A `class` goes to the dialog's content.
defineOptions({ inheritAttrs: false });
defineProps<{ title: string; value: string; testId: string; mono?: boolean }>();
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const { copied, copy } = useCopy();
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent v-bind="$attrs">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription><slot /></DialogDescription>
      </DialogHeader>
      <div class="flex gap-2">
        <Input
          :model-value="value"
          readonly
          :class="{ 'font-mono': mono }"
          :aria-label="title"
          :data-testid="testId"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <Button variant="outline" @click="copy(value).catch((e) => toast.error(errorMessage(e)))">
          <Icon :name="copied ? 'check' : 'copy'" />
          {{ t(copied ? "common.copied" : "common.copy") }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
