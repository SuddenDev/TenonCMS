import { useStorage } from "@vueuse/core";
import { computed, watch } from "vue";
import { useRoute } from "vue-router";
import { schema } from "@/shared/api";
import { usePendingEdits } from "@/shared/composables/usePendingEdits";
import { queryLocale } from "@/shared/locale";

// A throwing or missing storage only means the choice is not remembered.
const stored = useStorage("tenon-locale", "", undefined, { onError: () => {} });

/**
 * The language the admin edits and lists in. It is kept in `localStorage`, and nothing reloads: views watch `locale`.
 * Without `localization` in the schema, `locales` is empty and `locale` is `undefined`.
 */
export function useLocale() {
  const locales = computed(() => schema.value.localization?.locales ?? []);
  const defaultLocale = computed(() => schema.value.localization?.defaultLocale);
  const locale = computed<string | undefined>({
    get: () => (locales.value.includes(stored.value) ? stored.value : defaultLocale.value),
    set: (code) => (stored.value = code ?? ""),
  });

  /** Saves pending edits, then switches. An edit that is left asks first. */
  async function select(code: string) {
    if (await usePendingEdits().leave()) locale.value = code;
  }

  return { locales, defaultLocale, locale, select };
}

/** Applies `?locale=` of the admin URL when it is a configured locale. Call it once, in the layout. */
export function useLocaleFromRoute() {
  const route = useRoute();
  const { locales, locale } = useLocale();
  watch(
    [() => route.query.locale, locales],
    ([value]) => {
      const code = queryLocale(value, locales.value);
      if (code) locale.value = code;
    },
    { immediate: true },
  );
}
