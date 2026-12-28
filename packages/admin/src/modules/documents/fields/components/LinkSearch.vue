<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useDebounceFn } from "@vueuse/core";
import { client } from "@/shared/api";
import { text } from "@/shared/i18n";
import { useLocale } from "@/shared/composables/useLocale";
import type { LinkReference, LinkTargets } from "@core/links/config/types";
import { offersFile, urlFromText } from "@/modules/documents/fields/links";
import { injectLinks } from "@/modules/documents/fields/composables/useLinks";
import Icon from "@/shared/components/Icon.vue";
import { InputGroupAddon, InputGroupButton } from "@/shared/components/ui/input-group";
import {
  Combobox,
  ComboboxAnchor,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxViewport,
} from "@/shared/components/ui/combobox";

// One combobox: typing searches link targets by title, and text that looks like a URL offers to use it.
const props = defineProps<{
  id?: string;
  invalid?: boolean;
  readOnly?: boolean;
  /** The kinds the link MAY point to. */
  allows: { internal: boolean; external: boolean; file: boolean };
}>();
const emit = defineEmits<{
  select: [link: { href: string } | { reference: LinkReference }];
  /** The user wants to choose a media file. */
  file: [];
}>();
const { t } = useI18n();
const { locale } = useLocale();
const links = injectLinks();

const query = ref("");
const groups = ref<LinkTargets>([]);
const loading = ref(false);
const url = computed(() => urlFromText(query.value));
// Waits for the search, so the entry does not flash while results load.
const fileOffered = computed(
  () =>
    props.allows.file &&
    !loading.value &&
    offersFile(
      query.value,
      groups.value.reduce((n, g) => n + g.items.length, 0),
    ),
);
let requests = 0;

// A request that is not the newest, or that outlives the component, MUST NOT load or show its result.
const load = useDebounceFn(async (request: number) => {
  if (request !== requests) return;
  try {
    const found = await client.links.search({ query: query.value, locale: locale.value });
    if (request === requests) groups.value = found.filter((group) => group.items.length);
  } catch {
    if (request === requests) groups.value = [];
  } finally {
    if (request === requests) loading.value = false;
  }
}, 200);

function search() {
  if (!props.allows.internal) return;
  loading.value = true;
  load(++requests);
}

watch(query, search);
onBeforeUnmount(() => requests++);

function pick(value: unknown) {
  if (typeof value !== "string") return;

  const [kind, a, b] = JSON.parse(value) as [string, string?, string?];
  if (kind === "file") emit("file");
  else if (kind === "url") emit("select", { href: a! });
  else {
    const reference = { collection: a!, id: b! };
    const label = groups.value
      .find((g) => g.collection === a)
      ?.items.find((i) => i.id === b)?.label;
    if (label) links.remember(reference, label);
    emit("select", { reference });
  }
  query.value = "";
}
</script>

<template>
  <Combobox
    ignore-filter
    open-on-focus
    open-on-click
    :disabled="readOnly"
    @update:model-value="pick"
    @update:open="(open: boolean) => open && search()"
  >
    <ComboboxAnchor class="w-full">
      <ComboboxInput
        :id="id"
        v-model="query"
        data-testid="link-search"
        :aria-invalid="invalid"
        :disabled="readOnly"
        :placeholder="t(allows.internal ? 'links.search' : 'links.enterUrl')"
      >
        <InputGroupAddon
          v-if="allows.file"
          align="inline-end"
          class="border-none bg-transparent pr-1"
        >
          <InputGroupButton
            size="icon-xs"
            :disabled="readOnly"
            :aria-label="t('media.chooseFile')"
            :title="t('media.chooseFile')"
            @click="emit('file')"
          >
            <Icon name="paperclip" />
          </InputGroupButton>
        </InputGroupAddon>
      </ComboboxInput>
    </ComboboxAnchor>
    <ComboboxList>
      <ComboboxViewport>
        <ComboboxEmpty
          v-if="allows.internal && !(url && allows.external)"
          data-testid="link-search-empty"
        >
          {{ t(loading ? "common.loading" : "common.noMatches") }}
        </ComboboxEmpty>
        <ComboboxItem v-if="url && allows.external" :value="JSON.stringify(['url', url])">
          <Icon name="link" />
          <span class="truncate">{{ t("links.use", { url }) }}</span>
        </ComboboxItem>
        <ComboboxGroup
          v-for="group in groups"
          :key="group.collection"
          data-testid="link-search-group"
          :heading="text(group.label)"
        >
          <ComboboxItem
            v-for="item in group.items"
            :key="item.id"
            data-testid="link-search-result"
            :value="JSON.stringify(['reference', group.collection, item.id])"
          >
            {{ item.label }}
          </ComboboxItem>
        </ComboboxGroup>
        <ComboboxItem
          v-if="fileOffered"
          data-testid="link-search-file"
          :value="JSON.stringify(['file'])"
        >
          <Icon name="paperclip" />
          {{ t("links.file") }}
        </ComboboxItem>
      </ComboboxViewport>
    </ComboboxList>
  </Combobox>
</template>
