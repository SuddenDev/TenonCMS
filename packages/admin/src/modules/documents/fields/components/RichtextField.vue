<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { EditorContent } from "@tiptap/vue-3";
import { useI18n } from "vue-i18n";
import { client, errorMessage } from "@/shared/api";
import { text } from "@/shared/i18n";
import FieldFrame from "./FieldFrame.vue";
import type { FieldProps } from "../types";
import ImageDialog from "../richtext/ImageDialog.vue";
import LinkDialog from "../richtext/LinkDialog.vue";
import RichtextToolbar from "../richtext/RichtextToolbar.vue";
import { useRichtextEditor } from "../richtext/useRichtextEditor";
import type { RichtextDocument } from "@core/richtext/config/types";

const props = defineProps<FieldProps<"richtext">>();
const model = defineModel<RichtextDocument | null>();
const { t } = useI18n();
const { editor, busy, failure, operationError, hidden, broken, features, pluginControls } =
  useRichtextEditor(props, model);

// The admin does not load the site's CSS, so a class shows its `preview` styles, scoped to this editor.
const scope = useId();
const previewCss = computed(() =>
  (props.field.classes ?? [])
    .filter((c) => c.preview)
    .map((c) => {
      const element = c.on === "text" ? "span" : ":is(p, h1, h2, h3, h4, h5, h6)";
      return `[data-richtext="${scope}"] ${element}[data-class="${CSS.escape(c.name)}"] { ${cssText(c.preview!)} }`;
    })
    .join("\n"),
);

function cssText(style: Record<string, string | number>) {
  return Object.entries(style)
    .filter(([, value]) => !/[{}<;]/.test(String(value)))
    .map(([key, value]) => `${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${value};`)
    .join(" ");
}

// A dialog takes the focus, so the selection it applies to is kept from the moment it opens.
let selection = { from: 1, to: 1 };

function remember() {
  if (editor.value)
    selection = { from: editor.value.state.selection.from, to: editor.value.state.selection.to };
}

// Links
const linkOpen = ref(false);
const linkAttrs = ref<Record<string, any>>({});

function showLink() {
  remember();
  linkAttrs.value = editor.value?.getAttributes("link") ?? {};
  linkOpen.value = true;
}
function applyLink(attrs: Record<string, any>, label: string) {
  const e = editor.value;
  if (!e || props.field.readOnly) return;

  const chain = e.chain().focus().setTextSelection(selection);
  if (selection.from === selection.to && !e.isActive("link"))
    chain.insertContent({ type: "text", text: label, marks: [{ type: "link", attrs }] }).run();
  else
    chain
      .extendMarkRange("link")
      .setLink(attrs as any)
      .run();
}
function removeLink() {
  editor.value
    ?.chain()
    .focus()
    .setTextSelection(selection)
    .extendMarkRange("link")
    .unsetLink()
    .run();
}

// Images
const imageOpen = ref(false);

function showImage() {
  remember();
  imageOpen.value = true;
}
async function insertImage(id: string) {
  if (!editor.value || props.field.readOnly) return;

  operationError.value = "";

  try {
    const media = await client.findById("media", id);
    if (editor.value.isDestroyed) return;

    editor.value
      .chain()
      .focus()
      .setTextSelection(selection)
      .setImage({
        src: media.src ?? media.url,
        alt: media.alt ?? "",
        reference: { collection: "media", id },
      } as any)
      .run();
    imageOpen.value = false;
  } catch (e) {
    operationError.value = errorMessage(e);
  }
}
</script>
<template>
  <FieldFrame v-bind="props" v-slot="{ id, invalid, required }">
    <component :is="'style'" v-if="previewCss">{{ previewCss }}</component>
    <div
      :data-richtext="scope"
      class="border-input overflow-clip rounded-lg border"
      :aria-invalid="invalid"
      :aria-busy="busy"
    >
      <!-- loading -->
      <p v-if="busy" class="text-muted-foreground p-4 text-sm" role="status">
        {{ t("common.loading") }}
      </p>

      <!-- editor -->
      <template v-else-if="editor && !failure">
        <RichtextToolbar
          :editor="editor"
          :field="field"
          :features="features"
          :plugin-controls="pluginControls"
          @link="showLink"
          @image="showImage"
        />
        <p v-if="operationError" class="text-destructive px-4 pt-3 text-xs" role="alert">
          {{ operationError }}
        </p>
        <p v-if="hidden.length" class="text-muted-foreground px-4 pt-3 text-xs" role="status">
          {{ t("richtext.hidden", { names: hidden.join(", ") }) }}
        </p>
        <p v-if="broken" class="text-destructive px-4 pt-3 text-xs" role="status">
          {{ t("richtext.brokenLinks", { count: broken }) }}
        </p>
        <EditorContent
          :id="id"
          :editor="editor"
          :aria-invalid="invalid"
          :aria-required="required"
          :aria-label="text(field.label) ?? name"
        />
      </template>

      <!-- if could not be loaded -->
      <div v-if="failure" class="p-4">
        <p class="text-destructive text-sm" role="alert">
          {{ t("richtext.unsupported") }} {{ failure }}
        </p>
        <pre class="mt-3 max-h-48 overflow-auto text-xs">{{ JSON.stringify(model, null, 2) }}</pre>
      </div>
    </div>

    <LinkDialog
      v-model:open="linkOpen"
      :attrs="linkAttrs"
      @apply="applyLink"
      @remove="removeLink"
    />
    <ImageDialog v-model:open="imageOpen" :error="operationError" @insert="insertImage" />
  </FieldFrame>
</template>
