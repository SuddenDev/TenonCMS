<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import Icon from "@/shared/components/Icon.vue";
import { localeLabel } from "@/shared/locale";
import { Button } from "@/shared/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/shared/components/ui/item";

// `blocked`: what the document waits for, from `useParentGate()`. `title`: the parent's title.
// `locale`: the active language of a localized collection.
const props = defineProps<{
  blocked: "save" | "publish";
  title: string;
  locale?: string;
}>();
const emit = defineEmits<{ open: [] }>();
const { t, locale: uiLocale } = useI18n();

const description = computed(() => {
  const title = props.title || t("common.untitled");
  if (!props.locale) return t("nested.parent.unpublished", { title });
  const language = localeLabel(props.locale, uiLocale.value);
  return t(props.blocked === "save" ? "nested.parent.unsaved" : "nested.parent.unpublishedLocale", {
    title,
    language,
  });
});
</script>

<template>
  <Item variant="outline" class="border-warning/30 bg-warning/5 mt-4" data-testid="parent-notice">
    <ItemMedia
      variant="icon"
      class="border-warning/30 bg-warning/10 text-warning size-10 rounded-[6px] border"
    >
      <Icon name="list-tree" class="text-base" />
    </ItemMedia>
    <ItemContent>
      <ItemTitle>{{
        t(blocked === "save" ? "nested.parent.saveFirst" : "nested.parent.publishFirst")
      }}</ItemTitle>
      <ItemDescription class="line-clamp-none">{{ description }}</ItemDescription>
    </ItemContent>
    <ItemActions>
      <Button
        type="button"
        size="sm"
        class="bg-warning hover:bg-warning/70 dark:bg-warning dark:hover:bg-warning/70"
        data-testid="parent-notice-open"
        @click="emit('open')"
      >
        {{ t("nested.parent.open") }}
      </Button>
    </ItemActions>
  </Item>
</template>
