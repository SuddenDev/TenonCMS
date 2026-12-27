import { computed } from "vue";
import type { Collection } from "@core/schema";
import { useLocale } from "@/shared/composables/useLocale";

/**
 * The language of a document list. A localized collection lists the active language with fallback, so every row has a
 * title.
 * @returns `active`: the language, `undefined` for a collection without languages. `localeOptions`: the read options of
 * that language. `isTranslated()`: whether a document has a version in it.
 */
export function useListLocale(collection: () => Pick<Collection, "localized"> | undefined) {
  const { locale } = useLocale();
  const active = computed(() => (collection()?.localized ? locale.value : undefined));
  const localeOptions = computed(() =>
    active.value ? { locale: active.value, fallback: true } : {},
  );
  const isTranslated = (doc: Record<string, any>) =>
    !active.value || !Array.isArray(doc.locales) || doc.locales.includes(active.value);

  return { active, localeOptions, isTranslated };
}
