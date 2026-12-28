<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

/** The library's header actions: the view switch, "New folder" and the upload menu. */
defineProps<{ uploads: boolean; disabled: boolean }>();
const view = defineModel<"grid" | "list">("view", { required: true });
defineEmits<{ newFolder: []; uploadFiles: []; uploadFolder: [] }>();
const { t } = useI18n();
</script>

<template>
  <div class="-mr-2 flex flex-wrap items-center justify-end gap-2 @max-2xl:basis-full">
    <ToggleGroup
      type="single"
      variant="outline"
      required
      class="@max-2xl:mr-auto"
      :model-value="view"
      :aria-label="t('media.view')"
      @update:model-value="(value) => (view = value === 'list' ? 'list' : 'grid')"
    >
      <ToggleGroupItem data-testid="media-view-grid" value="grid" :aria-label="t('media.grid')">
        <Icon name="layout-grid" />
      </ToggleGroupItem>
      <ToggleGroupItem data-testid="media-view-list" value="list" :aria-label="t('media.list')">
        <Icon name="list" />
      </ToggleGroupItem>
    </ToggleGroup>
    <slot name="actions" />
    <Button
      data-testid="media-new-folder"
      v-if="uploads"
      type="button"
      variant="outline"
      :disabled="disabled"
      @click="$emit('newFolder')"
    >
      <Icon name="folder-plus" />
      <span class="@max-md:sr-only">{{ t("media.newFolder") }}</span>
    </Button>
    <DropdownMenu v-if="uploads">
      <DropdownMenuTrigger as-child>
        <Button data-testid="media-upload" type="button" :disabled="disabled"
          ><Icon name="upload" />{{ t("media.upload") }}<Icon name="chevron-down"
        /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem data-testid="media-upload-files" @select="$emit('uploadFiles')"
          ><Icon name="file-plus" />{{ t("media.uploadFiles") }}</DropdownMenuItem
        >
        <DropdownMenuItem data-testid="media-upload-folder" @select="$emit('uploadFolder')"
          ><Icon name="folder-plus" />{{ t("media.uploadFolder") }}</DropdownMenuItem
        >
      </DropdownMenuContent>
    </DropdownMenu>
    <slot name="actions-end" />
  </div>
</template>
