<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { Job } from "@core/jobs/types";
import type { Collection } from "@core/schema";
import { can } from "@/shared/access";
import { ago } from "@/shared/utils";
import { PaneMenuItem, type PaneLayout } from "@/shared/components/pane";
import { useStacked } from "@/shared/composables/usePanes";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import MediaThumb from "@/modules/media/components/MediaThumb.vue";
import PublicationStatus from "@/modules/documents/components/PublicationStatus.vue";
import { useNestedLabels } from "@/modules/documents/levels/composables/useNestedLabels";
import NestedCount from "@/modules/documents/levels/components/NestedCount.vue";
import type { Doc } from "@/modules/documents/fields/fields";
import type { TableColumn } from "@/modules/documents/table/columns";
import TableCellValue from "@/modules/documents/table/components/TableCellValue.vue";
import { useColumnLabel } from "@/modules/documents/table/composables/useColumnLabel";

// One document in the list of a level. `row.nested`: the count of its nested documents. `row.inside`: the title of its
// parent, in a search of every level. `fields`: the columns the detailed layout lists under the title. `canNest`: the
// document MAY hold nested documents. `hasChevrons`: a row of the list has a chevron, so one without it keeps the space.
//
// The component MUST keep a single root, the element of the row: the drag reads the rows as the children of the list,
// and the pane sets the drag state and what a click opens on it. The root is no anchor, because an anchor MUST NOT hold
// the menu button.
const props = defineProps<{
  row: {
    id: string;
    doc: Doc;
    title: string;
    updatedAt: string;
    translated: boolean;
    publishedAt: unknown;
    hasDraft: unknown;
    sharedDraft: unknown;
    scheduled?: Job[];
    nested: number;
    inside?: string;
    thumbnail?: Doc;
  };
  collection: Collection;
  layout: PaneLayout;
  fields: TableColumn[];
  active: boolean;
  canNest: boolean;
  hasChevrons: boolean;
}>();
const emit = defineEmits<{ duplicate: []; add: []; openNested: [] }>();

const { t, locale: adminLocale } = useI18n();
const stacked = useStacked();
const columnLabel = useColumnLabel();
const nestedLabels = useNestedLabels(() => props.collection);
const isEmpty = (value: unknown) =>
  value == null || value === "" || (Array.isArray(value) && !value.length);
</script>

<template>
  <PaneMenuItem
    as="div"
    role="link"
    tabindex="0"
    class="focus-visible:ring-ring/50 data-drop-parent:bg-info/10! outline-none focus-visible:ring-2 [&_[data-slot=pane-menu-item-end]]:opacity-100"
    :icon="collection.nav?.icon ?? 'file-text'"
    :subtitle="ago(row.updatedAt, adminLocale)"
    :active="active"
    :aria-current="active || undefined"
  >
    {{ row.title }}
    <template v-if="collection.thumbnailField" #icon>
      <MediaThumb
        v-if="row.thumbnail"
        :doc="row.thumbnail as never"
        sizes="40px"
        class="size-full"
        :data-testid="`thumb-${row.id}`"
      />
      <Icon v-else :name="collection.nav?.icon ?? 'file-text'" class="text-xs opacity-70" />
    </template>
    <template v-if="layout !== 'detailed' && row.inside" #subtitle>
      {{ t("nested.inside", { title: row.inside }) }}
    </template>
    <template v-else-if="layout === 'detailed' && fields.length" #subtitle>
      <span
        class="mt-1 grid grid-cols-[auto_minmax(0,2fr)] gap-x-4 gap-y-0.5"
        :data-testid="`pane-fields-${row.id}`"
      >
        <template v-for="c in fields" :key="c.key">
          <span :title="columnLabel(c)" class="max-w-16 truncate opacity-70">{{
            columnLabel(c)
          }}</span>
          <span
            class="wrap-break-words line-clamp-2"
            :data-testid="`pane-value-${row.id}-${c.key}`"
          >
            <template v-if="isEmpty(row.doc[c.key])">—</template>
            <template v-else-if="c.kind === 'datetime' && !c.field">{{
              ago(row.doc[c.key], adminLocale)
            }}</template>
            <TableCellValue v-else :column="c" :value="row.doc[c.key]" />
          </span>
        </template>
      </span>
      <span v-if="row.inside" class="mt-1 block truncate">{{
        t("nested.inside", { title: row.inside })
      }}</span>
    </template>
    <template #end>
      <span class="flex items-center gap-1.5">
        <!-- With a mouse, the menu takes no space until the row is hovered or has the focus. -->
        <span
          v-if="can(collection, 'create')"
          class="flex has-data-[state=open]:w-6 has-data-[state=open]:opacity-100 pointer-fine:w-0 pointer-fine:opacity-0 pointer-fine:group-focus-within/pane-menu-item:w-6 pointer-fine:group-focus-within/pane-menu-item:opacity-100 pointer-fine:group-hover/pane-menu-item:w-6 pointer-fine:group-hover/pane-menu-item:opacity-100"
        >
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button
                variant="ghost"
                size="icon-xs"
                :aria-label="t('documents.actions')"
                :data-testid="`row-menu-${row.id}`"
                @click.stop
              >
                <Icon name="ellipsis" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem @select="emit('duplicate')">
                <Icon name="copy" />{{ t("documents.duplicate") }}
              </DropdownMenuItem>
              <DropdownMenuItem
                v-if="canNest"
                :data-testid="`nested-add-${row.id}`"
                @select="emit('add')"
              >
                <Icon name="plus" />{{ nestedLabels.add() }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
        <NestedCount
          v-if="row.nested && !stacked"
          :count="row.nested"
          :label="nestedLabels.count(row.nested)"
          :data-testid="`nested-count-${row.id}`"
        />
        <span v-if="!row.translated" class="text-muted-foreground text-xs">
          {{ t("common.notTranslated") }}
        </span>
        <template v-else-if="collection.drafts !== false">
          <PublicationStatus :doc="row" :scheduled="row.scheduled" compact />
        </template>
        <!-- On a phone, the row opens the document and this button its nested documents. -->
        <Button
          v-if="row.nested && stacked"
          type="button"
          variant="outline"
          :class="[
            'min-w-11 gap-1 px-2 text-xs tabular-nums',
            layout === 'compact' ? 'h-7' : 'h-8',
          ]"
          :aria-label="`${nestedLabels.view()} (${row.nested})`"
          :data-testid="`nested-open-${row.id}`"
          @click.stop="emit('openNested')"
        >
          <span class="inline-block">{{ row.nested }}</span>
          <Icon name="chevron-right" class="cn-rtl-flip opacity-50" />
        </Button>
        <Icon
          v-else-if="row.nested"
          name="chevron-right"
          class="cn-rtl-flip opacity-50"
          :data-testid="`nested-chevron-${row.id}`"
        />
        <!-- Keeps the status of every row in one line. A list without chevrons needs no space for them. -->
        <span
          v-else-if="hasChevrons"
          :class="stacked ? 'w-11' : 'w-[1.2em]'"
          :data-testid="`nested-space-${row.id}`"
        />
      </span>
    </template>
  </PaneMenuItem>
</template>
