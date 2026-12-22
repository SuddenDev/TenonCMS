import { computed, ref, shallowRef, watch } from "vue";
import { client, schema } from "@/shared/api";
import { useLocale } from "@/shared";
import { titleField } from "@/modules/documents/fields";
import { parentIdOf } from "@/modules/documents/nested";

type Doc = Record<string, any>;

// Counts the writes of every open pane, because the parent MAY be saved in the pane next to the document.
const writes = ref(0);

/** Tells every open document that another one was written, so it checks its parent again. */
export const parentsChanged = () => void writes.value++;

/** How far a parent is in a language, as `requireParent()` in core sees it. */
export type ParentState = {
  title: string;
  /** The id of the document the parent sits in, `undefined` on the top level. */
  level?: string;
  /** It has a version in the language. */
  saved: boolean;
  /** It is published in the language. */
  live: boolean;
};

/**
 * Reads a parent of collection `name`. `locale`: the active language, `undefined` for a collection without languages.
 * Where the site falls back, the default language stands in for a missing one.
 */
export async function readParentState(
  name: string,
  id: string,
  locale: string | undefined,
): Promise<ParentState> {
  const entry = schema.value.collections![name]!;
  const { defaultLocale, fallback } = schema.value.localization ?? {};
  const title = (d: Doc) => String(d[titleField(entry)] || "");
  const level = (d: Doc) => parentIdOf(d[entry.nested!.parent]) ?? undefined;
  const at = (locale?: string): Promise<Doc> =>
    client.findById(name as never, id, {
      populate: false,
      ...(locale && { locale, fallback: false }),
    } as never);

  const own = await at(locale);
  if (!locale) {
    return { title: title(own), level: level(own), saved: true, live: !!own.publishedAt };
  }

  // The default language gives an untranslated parent its title and level and, where the site falls back, its content.
  const base = locale === defaultLocale ? own : await at(defaultLocale);
  const shown = fallback ? base : undefined;
  const translated = own.locales.includes(locale);
  return {
    title: title(own) || title(base),
    level: level(translated ? own : base),
    saved: translated || !!shown?.locales.includes(defaultLocale),
    live: !!own.publishedAt || !!shown?.publishedAt,
  };
}

/**
 * What a document of a nested collection waits for, as `requireParent()` in core checks it. `parent`: the id of its
 * parent. `first`: it has no version in the active language yet. `live`: it is published in it.
 * @returns `blocked`: `"save"` while the parent has no version in the language, `"publish"` while the parent is not
 * published, else `undefined`, also while unknown. `title`: the parent's title.
 * `level`: the id of the document the parent sits in, `undefined` on the top level.
 */
export function useParentGate(
  name: string,
  doc: () => { parent?: string | null; first: boolean; live: boolean },
) {
  const { locale } = useLocale();
  const found = shallowRef<ParentState>();
  const parent = computed(() => doc().parent ?? undefined);
  const active = computed(() =>
    schema.value.collections?.[name]?.localized ? locale.value : undefined,
  );

  let loads = 0;
  async function load() {
    const at = ++loads;
    const id = parent.value;
    const now = id
      ? await readParentState(name, id, active.value).catch(() => undefined)
      : undefined;
    if (at === loads) found.value = now;
  }

  watch(
    [parent, active],
    () => {
      found.value = undefined;
      void load();
    },
    { immediate: true },
  );
  // Each draft save counts as a write, so only a document that waits asks again.
  watch(writes, () => blocked.value && void load());

  const blocked = computed(() => {
    if (!found.value) return undefined;
    if (doc().first && !found.value.saved) return "save" as const;
    return doc().live || found.value.live ? undefined : ("publish" as const);
  });

  return {
    blocked,
    title: computed(() => found.value?.title ?? ""),
    level: computed(() => found.value?.level),
  };
}
