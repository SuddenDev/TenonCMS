import { shallowRef, watch } from "vue";
import { client, schema } from "@/shared/api";
import { titleField } from "@/modules/documents/fields/fields";
import { useListLocale } from "@/modules/documents/composables/useListLocale";

type Doc = Record<string, any>;

/**
 * The documents that a relation to `collection` can point to, in the active language with fallback. They load again
 * when the language changes.
 * @returns `docs`: every document of the collection. `title()`: its title, else its id. `isTranslated()`: whether a
 * document has a version in the active language.
 */
export function useRelationTargets(collection: string) {
  const { localeOptions, isTranslated } = useListLocale(
    () => schema.value.collections?.[collection],
  );
  // shortcut: loads the collection in full; add search and paging when collections grow.
  const docs = shallowRef<Doc[]>([]);

  watch(
    localeOptions,
    async (options) => {
      // A failed load leaves the documents as they are. The field keeps its value and shows the id without them.
      const found = await client
        .find(collection, { populate: false, ...options })
        .catch(() => undefined);
      // A slow answer for the previous language MUST NOT replace the current one.
      if (found && options === localeOptions.value) docs.value = found;
    },
    { immediate: true },
  );

  function title(doc: Doc) {
    const entry = schema.value.collections?.[collection];
    return String((entry && doc[titleField(entry)]) || doc.id);
  }

  return { docs, title, isTranslated };
}
