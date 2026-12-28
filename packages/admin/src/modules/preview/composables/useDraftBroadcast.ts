import { useDebounceFn } from "@vueuse/core";
import { inject, type Ref } from "vue";
import { client, schema, type Fields } from "@/shared/api";
import { useLocale } from "@/shared/composables/useLocale";
import { registryKey } from "@/shared/options";
import { resolveDraft } from "@/modules/preview/draft-documents";
import { createRichtextRenderer } from "@/modules/preview/render-richtext";
import type { AdminMessage } from "@/modules/preview/composables/usePreviewChannel";
import type { LinkReference, LinkResolution } from "@core/links/config/types";
import { linkKey } from "@core/links/runtime/value";

/**
 * Sends the unsaved form state to the preview pages as a `draft` message.
 * Image, file and relation fields go out as their documents, read like a page reads them, in the target's language.
 * Links go out with their `href` and `title`, richtext as HTML.
 */
export function useDraftBroadcast(options: {
  /** The collection or global the form edits, with its fields. An empty `id` is a global. */
  name: Ref<string>;
  id: Ref<string>;
  fields: Ref<Fields>;
  /** The form state. `undefined` sends nothing. */
  draft: Ref<Record<string, unknown> | undefined>;
  /** The language of a localized collection or global, else `undefined`. */
  localeOf: (collection: string, global?: boolean) => string | undefined;
  send: (message: AdminMessage) => void;
}) {
  const { name, id, fields, draft, localeOf, send } = options;
  const { locale } = useLocale();
  const toHtml = createRichtextRenderer(inject(registryKey, {}));

  let documents = new Map<string, Promise<unknown>>();
  const loadDocument = (collection: string, id: string) => {
    const l = localeOf(collection);
    const key = `${collection}:${id}:${l ?? ""}`;
    if (!documents.has(key))
      documents.set(
        key,
        client.findById(collection, id, { locale: l, richtext: schema.value.richtext }),
      );
    return documents.get(key)!;
  };
  const resolveLink = (reference: LinkReference) => {
    const key = `link:${linkKey(reference)}:${reference.deleted ?? ""}:${locale.value}`;
    if (!documents.has(key))
      documents.set(
        key,
        client.links
          .resolve([reference], { locale: locale.value })
          .then(([resolved]) => resolved)
          .catch(() => ({ href: null, broken: true })),
      );
    return documents.get(key) as Promise<LinkResolution>;
  };

  // The document and language of the form. A draft resolved for another one is dropped.
  const active = () => localeOf(name.value, !id.value);
  const scope = () => `${name.value}:${id.value}:${active() ?? ""}`;
  let sent = 0;
  const broadcast = useDebounceFn(async () => {
    if (!name.value || !draft.value) return;
    const n = ++sent;
    const at = scope();
    const html: Record<string, string> = {};
    const data = await resolveDraft(
      fields.value,
      draft.value,
      loadDocument,
      resolveLink,
      async (document, path) => void (html[path] = await toHtml(document)),
    );
    if (n !== sent || at !== scope()) return;
    const l = active();
    // The form state holds Vue proxies, which `postMessage` cannot clone.
    send({
      type: "draft",
      collection: name.value,
      id: id.value,
      data: JSON.parse(JSON.stringify(data)),
      richtext: { output: schema.value.richtext ?? "html", html },
      ...(l && { locale: l }),
    });
  }, 50);

  /** Drops the loaded documents and links. A save calls it, because a document MAY have changed. */
  function forgetDocuments() {
    documents = new Map();
  }

  return { broadcast, forgetDocuments };
}
