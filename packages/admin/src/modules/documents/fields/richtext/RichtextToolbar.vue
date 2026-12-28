<script setup lang="ts">
import { computed } from "vue";
import type { Editor } from "@tiptap/core";
import { useI18n } from "vue-i18n";
import { schema } from "@/shared/api";
import { text } from "@/shared/i18n";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/shared/components/ui/native-select";
import Icon from "@/shared/components/Icon.vue";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/shared/components/ui/dropdown-menu";
import PaneExpandButton from "@/shared/components/pane/PaneExpandButton.vue";
import type { RichtextControl } from "@core/richtext/config/types";
import type { FieldProps } from "../types";
import { aligns, controls, endControls, tableActions } from "./controls";

const props = defineProps<{
  editor: Editor;
  field: FieldProps<"richtext">["field"];
  /** The features the field allows. A control shows only for an allowed feature. */
  features: readonly string[];
  pluginControls: { feature: string; control: RichtextControl }[];
}>();
/** The field opens the dialog, because it remembers the selection the dialog applies to. */
const emit = defineEmits<{ link: []; image: [] }>();
const { t } = useI18n();

const on = (name: string) => props.features.includes(name);
const toolbar = computed(() => controls.filter((c) => on(c.name)));

// Block type
const blockValue = computed(() => {
  return props.editor.isActive("heading")
    ? String(props.editor.getAttributes("heading").level)
    : "paragraph";
});

function block(event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  const chain = props.editor.chain().focus();

  if (value === "paragraph") chain.setParagraph().run();
  else chain.setHeading({ level: Number(value) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
}

// Classes
const blockClasses = computed(() => props.field.classes?.filter((c) => c.on === "block") ?? []);
const textClasses = computed(() => props.field.classes?.filter((c) => c.on === "text") ?? []);
const blockType = () => (props.editor.isActive("heading") ? "heading" : "paragraph");
const blockClass = computed(() => props.editor.getAttributes(blockType()).class ?? null);
const textClass = computed(() => props.editor.getAttributes("textClass").class ?? null);

function toggleBlockClass(name: string) {
  const value = blockClass.value === name ? null : name;
  props.editor.chain().focus().updateAttributes(blockType(), { class: value }).run();
}
function toggleTextClass(name: string) {
  const chain = props.editor.chain().focus();
  if (textClass.value === name) chain.unsetMark("textClass").run();
  else chain.setMark("textClass", { class: name }).run();
}
</script>
<template>
  <div
    role="toolbar"
    :aria-label="t('richtext.toolbar')"
    class="bg-background from-muted/30 to-muted/30 border-border sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b bg-linear-to-b p-1.5"
  >
    <fieldset :disabled="field.readOnly" class="contents" data-testid="richtext-controls">
      <NativeSelect
        v-if="on('heading')"
        :model-value="blockValue"
        size="sm"
        data-testid="richtext-block"
        class="max-w-32 [&>select]:text-xs"
        :aria-label="t('richtext.block')"
        @change="block"
      >
        <NativeSelectOption value="paragraph">{{ t("richtext.paragraph") }}</NativeSelectOption>
        <NativeSelectOption v-for="level in 6" :key="level" :value="level">
          {{ t("richtext.heading") }} {{ level }}
        </NativeSelectOption>
      </NativeSelect>
      <DropdownMenu v-if="field.classes?.length">
        <DropdownMenuTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('richtext.classes')"
            :title="t('richtext.classes')"
            :aria-pressed="!!(blockClass || textClass)"
            :class="(blockClass || textClass) && 'bg-accent'"
            ><Icon name="palette"
          /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="min-w-48">
          <template v-if="blockClasses.length">
            <DropdownMenuLabel>{{ t("richtext.blockClass") }}</DropdownMenuLabel>
            <DropdownMenuCheckboxItem
              v-for="c in blockClasses"
              :key="c.name"
              :model-value="blockClass === c.name"
              @select="toggleBlockClass(c.name)"
            >
              <span :style="c.preview">{{ text(c.label) ?? c.name }}</span>
            </DropdownMenuCheckboxItem>
          </template>
          <DropdownMenuSeparator v-if="blockClasses.length && textClasses.length" />
          <template v-if="textClasses.length">
            <DropdownMenuLabel>{{ t("richtext.textClass") }}</DropdownMenuLabel>
            <DropdownMenuCheckboxItem
              v-for="c in textClasses"
              :key="c.name"
              :model-value="textClass === c.name"
              @select="toggleTextClass(c.name)"
            >
              <span :style="c.preview">{{ text(c.label) ?? c.name }}</span>
            </DropdownMenuCheckboxItem>
          </template>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        v-for="control in toolbar"
        :key="control.name"
        type="button"
        variant="ghost"
        size="icon-sm"
        :title="t(`richtext.${control.name}`)"
        :aria-label="t(`richtext.${control.name}`)"
        :aria-pressed="control.active?.(editor)"
        :class="control.active?.(editor) && 'bg-accent'"
        @click="control.run(editor)"
        ><Icon :name="control.icon"
      /></Button>
      <template v-if="on('textAlign')"
        ><Button
          v-for="(icon, align) in aligns"
          :key="align"
          type="button"
          variant="ghost"
          size="icon-sm"
          :aria-label="t(`richtext.${align}`)"
          :title="t(`richtext.${align}`)"
          :aria-pressed="editor.isActive({ textAlign: align })"
          @click="editor.chain().focus().setTextAlign(align).run()"
          ><Icon :name="icon" /></Button
      ></template>
      <Label
        v-if="on('color')"
        class="hover:bg-accent size-7 cursor-pointer justify-center gap-0 rounded"
        :title="t('richtext.color')"
        ><Input
          type="color"
          class="size-5 cursor-pointer rounded-none border-0 p-0 dark:bg-transparent"
          :aria-label="t('richtext.color')"
          @input="
            editor
              .chain()
              .focus()
              .setColor(($event.target as HTMLInputElement).value)
              .run()
          "
      /></Label>
      <Button
        v-if="on('link')"
        type="button"
        variant="ghost"
        size="icon-sm"
        :aria-label="t('richtext.link')"
        :title="t('richtext.link')"
        :aria-pressed="editor.isActive('link')"
        data-testid="richtext-link"
        @click="emit('link')"
        ><Icon name="link"
      /></Button>
      <Button
        v-if="on('image') && schema.media"
        type="button"
        variant="ghost"
        size="icon-sm"
        :aria-label="t('richtext.image')"
        :title="t('richtext.image')"
        @click="emit('image')"
        ><Icon name="image"
      /></Button>
      <DropdownMenu v-if="on('table')"
        ><DropdownMenuTrigger as-child
          ><Button
            type="button"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('richtext.table')"
            :title="t('richtext.table')"
            ><Icon name="table" /></Button></DropdownMenuTrigger
        ><DropdownMenuContent
          ><DropdownMenuItem
            @select="
              editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            "
            >{{ t("richtext.insertTable") }}</DropdownMenuItem
          ><DropdownMenuItem
            v-for="action in tableActions"
            :key="action"
            :disabled="!editor.isActive('table')"
            @select="editor.chain().focus()[action]().run()"
            >{{ t(`richtext.${action}`) }}</DropdownMenuItem
          ></DropdownMenuContent
        ></DropdownMenu
      >
      <Button
        v-for="({ feature, control }, index) in pluginControls"
        :key="`${feature}-${index}`"
        type="button"
        variant="ghost"
        size="sm"
        :disabled="control.disabled?.(editor)"
        :aria-pressed="control.active?.(editor)"
        @click="control.run(editor)"
        >{{ text(control.label) }}</Button
      >
      <Button
        v-for="control in endControls"
        :key="control.name"
        type="button"
        variant="ghost"
        size="icon-sm"
        :disabled="control.disabled?.(editor)"
        :data-testid="`richtext-${control.name}`"
        :aria-label="t(`richtext.${control.name}`)"
        :title="t(`richtext.${control.name}`)"
        @click="control.run(editor)"
        ><Icon :name="control.icon"
      /></Button>
    </fieldset>
    <div class="ml-auto"><PaneExpandButton /></div>
  </div>
</template>
