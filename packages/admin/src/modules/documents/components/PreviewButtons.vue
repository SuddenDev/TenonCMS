<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import { usePendingEdits } from "@/shared/composables/usePendingEdits";
import Icon from "@/shared/components/Icon.vue";
import { Button } from "@/shared/components/ui/button";
import WithTooltip from "@/shared/components/WithTooltip.vue";
import { safeUrl } from "@/shared/site-url";
import { errorMessage } from "@/shared/api";

// `editor`: the document's route in the visual editor.
// `url`: resolves the page's URL. It runs after pending edits are saved.
const props = defineProps<{ editor: string; url: () => Promise<string | null> }>();
const { t } = useI18n();
const { flush } = usePendingEdits();
const opening = ref(false);

// The tab MUST open before the first await, or a popup blocker stops it.
async function openPreview() {
  const tab = window.open("", "_blank");
  if (!tab) return;
  tab.opener = null;
  opening.value = true;

  try {
    await flush();
    const url = safeUrl(await props.url());
    if (!url) throw new Error(t("preview.none"));
    tab.location.href = url;
  } catch (e) {
    tab.close();
    toast.error(errorMessage(e));
  } finally {
    opening.value = false;
  }
}
</script>

<template>
  <!-- The visual editor needs room for the page next to the form. -->
  <WithTooltip :label="t('nav.visualEditor')">
    <Button
      as-child
      variant="ghost"
      size="icon-sm"
      class="max-sm:hidden"
      :aria-label="t('nav.visualEditor')"
    >
      <RouterLink :to="editor"><Icon name="eye" /></RouterLink>
    </Button>
  </WithTooltip>
  <WithTooltip :label="t('common.preview')">
    <Button
      variant="ghost"
      size="icon-sm"
      :aria-label="t('common.preview')"
      :disabled="opening"
      @click="openPreview"
    >
      <Icon name="external-link" />
    </Button>
  </WithTooltip>
</template>
