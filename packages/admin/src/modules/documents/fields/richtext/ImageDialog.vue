<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import MediaField from "@/modules/media/components/MediaField.vue";

/** `error` is the message of a failed insert. The dialog stays open, so it shows it. */
defineProps<{ error: string }>();
const emit = defineEmits<{ insert: [id: string] }>();
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const imageId = ref<string | null>(null);

watch(open, (visible) => {
  if (visible) imageId.value = null;
});
</script>
<template>
  <Dialog v-model:open="open"
    ><DialogContent
      ><DialogHeader><DialogTitle>{{ t("richtext.image") }}</DialogTitle></DialogHeader
      ><MediaField v-model="imageId" :field="{ type: 'image' }" />
      <p v-if="error" role="alert" class="text-destructive text-sm">
        {{ error }}
      </p>
      <DialogFooter
        ><Button type="button" :disabled="!imageId" @click="imageId && emit('insert', imageId)">{{
          t("media.select")
        }}</Button></DialogFooter
      ></DialogContent
    ></Dialog
  >
</template>
