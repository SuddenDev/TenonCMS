<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { injectLinks } from "@/modules/documents/fields/composables/useLinks";
import LinkInput from "../components/LinkInput.vue";
import { isLinkSuffix, withSuffix } from "@core/links/runtime/url";

/** The attributes of a link mark. A URL link holds its suffix in `href`; only a reference has `suffix`. */
const props = defineProps<{ attrs: Record<string, any> }>();
const emit = defineEmits<{ apply: [attrs: Record<string, any>, label: string]; remove: [] }>();
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const links = injectLinks();
const value = ref<Record<string, any> | null>(null);
const valid = computed(
  () => !!value.value && (!value.value.suffix || isLinkSuffix(value.value.suffix)),
);

watch(open, (visible) => {
  if (visible) value.value = linkValue(props.attrs);
});

// A reference's `href` is the resolved path, which the link value does not hold.
function linkValue(attrs: Record<string, any>) {
  const { reference, href, suffix, target } = attrs;
  const url = href ? { href } : null;
  const to = reference ? { reference, ...(suffix && { suffix }) } : url;
  return to && { ...to, ...(target && target !== "_self" && { target }) };
}

function apply() {
  const link = value.value;
  if (!link || !valid.value) return;

  const target = link.target ?? "_self";
  const href = link.reference ? null : withSuffix(link.href, link.suffix);
  const label =
    (link.reference && links.resolve(link.reference)?.title) || href || t("richtext.link");
  emit(
    "apply",
    {
      href,
      reference: link.reference ?? null,
      suffix: (link.reference && link.suffix) || null,
      target,
      rel: target === "_blank" ? "noopener noreferrer" : null,
    },
    label,
  );
  open.value = false;
}
</script>
<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-lg" :aria-describedby="undefined" data-testid="link-dialog">
      <DialogHeader>
        <DialogTitle>{{ t("richtext.link") }}</DialogTitle>
      </DialogHeader>
      <form class="flex min-w-0 flex-col gap-6" @submit.prevent="apply">
        <LinkInput v-model="value" />
        <DialogFooter>
          <Button
            v-if="attrs.reference || attrs.href"
            type="button"
            variant="ghost"
            @click="
              emit('remove');
              open = false;
            "
          >
            {{ t("richtext.unlink") }}
          </Button>
          <Button type="submit" :disabled="!valid" data-testid="link-apply">
            {{ t("richtext.addLink") }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
