import type { Extensions } from "@tiptap/core";
import { schema } from "@/shared/api";
import { type ClientRegistry, loadClientRef } from "../../../../core/src/admin/browser/lazy-mount";
import type {
  RichtextBrowserExtension,
  RichtextDocument,
} from "../../../../core/src/richtext/config/types";

/**
 * Renders rich text of a draft as HTML, for a page that reads HTML. The renderer and the custom extensions load on the
 * first call.
 * @returns A function that renders one document. Like in a read, a text that cannot render is empty.
 */
export function createRichtextRenderer(registry: ClientRegistry) {
  let setup: ReturnType<typeof loadRenderer> | undefined;

  return async (document: RichtextDocument): Promise<string> => {
    const { renderRichtext, extensions } = await (setup ??= loadRenderer(registry));
    try {
      return renderRichtext(document, extensions);
    } catch {
      return "";
    }
  };
}

async function loadRenderer(registry: ClientRegistry) {
  const { renderRichtext } = await import("../../../../core/src/richtext/runtime/render");
  const extensions: Record<string, Extensions> = {};

  for (const [name, { client }] of Object.entries(schema.value.admin?.richtext?.extensions ?? {}))
    try {
      const browser = await loadClientRef<RichtextBrowserExtension>(client, registry);
      extensions[name] = browser.extensions;
    } catch {
      // The field of this extension shows the error. Text without the extension still renders.
    }

  return { renderRichtext, extensions };
}
