import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import { Editor } from "@tiptap/vue-3";
import { getSchema, type Extensions } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import { schema, client, errorMessage } from "@/shared/api";
import { text } from "@/shared/i18n";
import { registryKey } from "@/shared/options";
import { useLocale } from "@/shared/composables/useLocale";
import { loadClientRef } from "@core/admin/browser/lazy-mount";
import {
  classPlaces,
  RICHTEXT_DEFAULTS,
  richtextExtensions,
} from "@core/richtext/runtime/extensions";
import { storedRichtext, richtextReferences } from "@core/richtext/runtime/walk";
import { checkRichtextContent, pruneRichtext } from "@core/richtext/runtime/validation";
import type {
  RichtextBrowserExtension,
  RichtextControl,
  RichtextDocument,
} from "@core/richtext/config/types";
import type { FieldProps } from "../types";
import { decorateReferences } from "./decorate";

const empty: RichtextDocument = { type: "doc", content: [{ type: "paragraph" }] };

/**
 * The editor of one richtext field. It loads the extensions the field allows, keeps the model and the editor in step
 * and resolves the URLs of references.
 * MUST be called in the field's setup: it mounts the editor with the component and destroys it on unmount.
 * @returns `failure` holds why the editor cannot show the document. `operationError` holds a failed request and is
 *   writable, so the field reports its own requests there. `hidden` lists the marks and attributes the field does not
 *   offer: they are hidden, and removed on the next edit.
 */
export function useRichtextEditor(
  props: FieldProps<"richtext">,
  model: Ref<RichtextDocument | null | undefined>,
) {
  const { locale } = useLocale();
  const registry = inject(registryKey, {});

  const editor = shallowRef<Editor>();
  const failure = ref("");
  const busy = ref(true);
  const operationError = ref("");
  const hidden = ref<string[]>([]);
  const pluginControls = ref<{ feature: string; control: RichtextControl }[]>([]);
  let disposed = false;
  let extensions: Extensions = [];
  let editorSchema: Schema;

  // The same default as the server: the short built-in list and every registered extension.
  const features = computed<readonly string[]>(
    () =>
      props.field.allowed ?? [
        ...RICHTEXT_DEFAULTS,
        ...Object.keys(schema.value.admin?.richtext?.extensions ?? {}),
      ],
  );

  onMounted(async () => {
    try {
      const extra: Record<string, Extensions> = {};

      for (const [feature, registration] of Object.entries(
        schema.value.admin?.richtext?.extensions ?? {},
      )) {
        if (!features.value.includes(feature)) continue;

        const browser = await loadClientRef<RichtextBrowserExtension>(
          registration.client,
          registry,
        );
        if (!browser || !Array.isArray(browser.extensions))
          throw new Error(`Invalid rich text extension: ${feature}`);

        extra[feature] = browser.extensions;
        for (const control of browser.controls ?? [])
          pluginControls.value.push({ feature, control });
      }
      if (disposed) return;

      extensions = richtextExtensions(props.field.allowed, extra, {
        ...classPlaces(props.field.classes),
        attribute: "data-class",
      });
      editorSchema = getSchema(extensions);
      const { value: document, dropped } = pruneRichtext(model.value ?? empty, editorSchema);
      checkRichtextContent(document, editorSchema);
      hidden.value = dropped;

      const initial = richtextReferences(document).length
        ? await client.links.resolve(document, { locale: locale.value })
        : document;
      if (disposed) return;

      referenceSignature = signature(initial);
      editor.value = new Editor({
        extensions,
        content: initial,
        editable: !props.field.readOnly,
        enableContentCheck: true,
        editorProps: {
          attributes: {
            class: "cms-richtext-content",
            "data-testid": "richtext-editor",
            role: "textbox",
            "aria-multiline": "true",
            "aria-label": text(props.field.label) ?? props.name,
            "aria-required": String(!!props.field.required && !props.loose),
          },
          handleDOMEvents: {
            blur: () => {
              emitBlur();
              return false;
            },
          },
        },
        onUpdate: ({ editor: e }) => {
          hidden.value = [];
          // A cleared field saves null, like a cleared text input, so templates can skip it.
          model.value = e.isEmpty
            ? null
            : (storedRichtext(e.getJSON() as RichtextDocument) as RichtextDocument);
          refreshReferences();
        },
        onContentError: ({ error }) => {
          failure.value = error.message;
          editor.value?.setEditable(false);
        },
      });
    } catch (e) {
      failure.value = errorMessage(e);
    } finally {
      if (!disposed) busy.value = false;
    }
  });

  function emitBlur() {
    editor.value?.view.dom.dispatchEvent(new Event("change", { bubbles: true }));
  }
  watch(
    () => props.field.readOnly,
    (value) => editor.value?.setEditable(!value && !failure.value),
  );
  watch(
    model,
    (value) => {
      const e = editor.value;
      if (!e || (value == null && e.isEmpty)) return;

      const next = pruneRichtext(value ?? empty, editorSchema);
      if (
        JSON.stringify(storedRichtext(e.getJSON() as RichtextDocument)) ===
        JSON.stringify(next.value)
      )
        return;

      try {
        checkRichtextContent(next.value, editorSchema);
        e.commands.setContent(next.value, { emitUpdate: false, errorOnInvalidContent: true });
        hidden.value = next.dropped;

        referenceSignature = "";
        refreshReferences();
      } catch (error) {
        failure.value = errorMessage(error);
        e.setEditable(false);
      }
    },
    { deep: true },
  );
  onBeforeUnmount(() => {
    disposed = true;
    editor.value?.destroy();
  });

  // Reference resolution
  let referenceRequest = 0;
  let referenceSignature = "";
  const broken = computed(() => {
    return editor.value
      ? richtextReferences(editor.value.getJSON() as RichtextDocument).filter(
          (r) => r.reference.deleted || r.node.attrs?.broken,
        ).length
      : 0;
  });

  function signature(document: RichtextDocument) {
    return JSON.stringify(richtextReferences(document).map((r) => r.reference));
  }
  async function refreshReferences() {
    const e = editor.value;
    if (!e) return;

    const document = storedRichtext(e.getJSON() as RichtextDocument) as RichtextDocument;
    const next = signature(document);
    if (next === referenceSignature) return;

    referenceSignature = next;
    const request = ++referenceRequest;

    try {
      const resolved = await client.links.resolve(document, { locale: locale.value });
      if (!disposed && request === referenceRequest && editor.value)
        decorateReferences(editor.value, resolved);
    } catch (error) {
      if (!disposed && request === referenceRequest) {
        referenceSignature = "";
        operationError.value = errorMessage(error);
      }
    }
  }

  return { editor, busy, failure, operationError, hidden, broken, features, pluginControls };
}
