import { computed, ref } from "vue";
import { client, schema } from "@/shared/api";
import type { EntryApi } from "@/modules/documents/entry-api";
import { hasStructure, type StructureMenu } from "@/modules/documents/sync-structure";
import type { SyncChoice } from "@core/content/writes/sync-structure";
import { useLocale } from "@/shared/composables/useLocale";
import { usePerspective } from "@/shared/composables/usePerspective";
import { type LocaleRow, localeStatus, rowState } from "@/modules/documents/locale-status";

type Doc = Record<string, unknown>;

/**
 * The languages of a localized document or global: read and write options for the active language, the state of
 * every language, the default language's data for placeholders and the locale actions.
 * `name` is the collection or global. `stored()` is `false` until a new document is saved. `doc` is the active
 * language's latest document.
 * Without a localized entry everything is empty and the options add nothing.
 */
export function useTranslations(
  entry: () => { localized?: boolean } | undefined,
  name: string,
  api: Pick<EntryApi, "find" | "copyLocale" | "removeLocale" | "setSyncStructure" | "discard">,
  stored: () => boolean,
  doc: () => Doc | null,
) {
  const { locales, defaultLocale, locale } = useLocale();
  const localized = computed(() => !!entry()?.localized && locales.value.length > 0);
  const active = computed(() => (localized.value ? locale.value : undefined));
  // The Published view shows what the site shows, so it keeps the fallback.
  const fallback = usePerspective().perspective === "drafts" ? false : undefined;

  /** Options of a read of the active language. */
  const read = () => (active.value ? { locale: active.value, fallback } : {});
  /** Options of a write in the active language. */
  const write = () => (active.value ? { locale: active.value } : {});

  // The languages with a row, and the last read of every language. `existing` is `null` while unknown.
  const existing = ref<string[] | null>(null);
  const loaded = ref(false);
  const reads = ref<Record<string, Doc | undefined>>({});

  async function refresh() {
    if (!localized.value || !stored()) {
      existing.value = null;
      reads.value = {};
      return;
    }

    const docs = await Promise.all(
      locales.value.map((l) => api.find({ locale: l, fallback }).catch(() => undefined)),
    );

    loaded.value = true;
    const listed = docs.find((d) => Array.isArray(d?.locales))?.locales;
    existing.value = (listed as string[] | undefined) ?? null;
    reads.value = Object.fromEntries(locales.value.map((l, i) => [l, docs[i]]));
  }

  function row(l: string): LocaleRow {
    if (existing.value && !existing.value.includes(l)) return undefined;

    const d = l === active.value ? doc() : reads.value[l];

    return d
      ? { publishedAt: (d.publishedAt as string | null) ?? null, hasDraft: !!d.hasDraft }
      : undefined;
  }

  const status = computed(() =>
    localeStatus({
      locales: locales.value,
      active: active.value ?? "",
      rows: Object.fromEntries(locales.value.map((l) => [l, row(l)])),
      sharedDraft: doc()?.sharedDraft === true,
    }),
  );

  /**
   * What a publish has something for: the languages with a draft, or for an entry without languages whether the
   * document has one. Empty while the languages load.
   */
  const publishable = computed((): string[] | boolean => {
    if (localized.value) return loaded.value ? status.value.publishable : [];
    const d = doc();
    return (
      !!d &&
      rowState({
        publishedAt: (d.publishedAt as string | null) ?? null,
        hasDraft: !!d.hasDraft,
      }) === "draft"
    );
  });

  /** The default language's data, for placeholders. Not for the default language itself. */
  const defaults = computed(() =>
    active.value && active.value !== defaultLocale.value
      ? reads.value[defaultLocale.value!]
      : undefined,
  );

  // The default of the entry, from the `tenon:structure` setting, for documents that do not follow it yet.
  const setting = ref<Record<string, unknown>>({});
  /** The Structure submenu state, or `undefined` for an entry without lists or a document without a structure state. */
  const structure = computed((): StructureMenu | undefined => {
    const e = entry();
    const d = doc();
    if (
      !localized.value ||
      !e ||
      !hasStructure(e as never) ||
      typeof d?.syncStructure !== "boolean"
    )
      return undefined;
    const followsDefault = d.syncStructureDefault === true;
    const set = setting.value[name];
    const fallback =
      typeof set === "boolean" ? set : ((e as { syncStructure?: boolean }).syncStructure ?? true);
    return {
      synced: d.syncStructure,
      followsDefault,
      defaultOn: followsDefault ? d.syncStructure : fallback,
    };
  });
  if (schema.value.globals?.["tenon:structure"])
    client.getGlobal("tenon:structure", { populate: false }).then(
      (g) => (setting.value = g as Record<string, unknown>),
      () => {},
    );

  /** Switches the structure from the active language. With `dryRun`, returns the counts per language. */
  const setStructure = (sync: SyncChoice, dryRun = false) =>
    api.setSyncStructure(sync, { locale: active.value, dryRun });

  /** Drops the shared draft and every language's draft. A document that was never published is deleted: `null`. */
  const discardAll = () => api.discard({ all: true });

  return {
    localized,
    active,
    locales,
    defaultLocale,
    read,
    write,
    refresh,
    status,
    publishable,
    defaults,
    loaded,
    copy: api.copyLocale,
    remove: api.removeLocale,
    discardAll,
    structure,
    setStructure,
  };
}
