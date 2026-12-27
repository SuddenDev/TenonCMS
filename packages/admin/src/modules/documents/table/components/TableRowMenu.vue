<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { Collection } from "../../../../../../core/src/schema";
import { can } from "@/shared/access";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

// The actions of one row. Each shows only when the user MAY do it. `addNested`: the text of the action that adds a
// document inside this one, for a nested collection.
defineProps<{ row: Record<string, any>; collection: Collection; addNested?: string }>();
const emit = defineEmits<{ open: []; duplicate: []; "add-nested": []; remove: [] }>();
const { t } = useI18n();
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        :data-testid="`row-menu-${row.id}`"
        :aria-label="t('documents.actions')"
      >
        <Icon name="ellipsis" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem data-testid="row-open" @select="emit('open')">
        <Icon name="arrow-up-right" />{{ t("common.open") }}
      </DropdownMenuItem>
      <DropdownMenuItem
        v-if="can(collection, 'create')"
        data-testid="row-duplicate"
        @select="emit('duplicate')"
      >
        <Icon name="copy" />{{ t("documents.duplicate") }}
      </DropdownMenuItem>
      <DropdownMenuItem
        v-if="addNested && can(collection, 'create')"
        :data-testid="`nested-add-${row.id}`"
        @select="emit('add-nested')"
      >
        <Icon name="plus" />{{ addNested }}
      </DropdownMenuItem>
      <template v-if="can(collection, 'delete', row)">
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" data-testid="row-delete" @select="emit('remove')">
          <Icon name="trash" />{{ t("common.delete") }}
        </DropdownMenuItem>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
