import type { SyncChoice } from "@core/content/writes/sync-structure";
import { computed, ref, watch } from "vue";
import { type Data, type Fields, errorMessage } from "@/shared/api";
import { useLocale } from "@/shared/composables/useLocale";
import { usePendingEdits } from "@/shared/composables/usePendingEdits";
import { usePerspective } from "@/shared/composables/usePerspective";
import { DeletionCancelled } from "@/shared/linked-deletion";
import type { EntryApi } from "@/modules/documents/entry-api";
import type { JobTarget } from "@/modules/documents/schedules";
import { useLock } from "@/modules/documents/composables/useLock";
import { useSchedules } from "@/modules/documents/composables/useSchedules";
import { useTranslations } from "@/modules/documents/composables/useTranslations";

type Doc = Record<string, unknown>;

type Entry = {
  fields: Fields;
  drafts?: boolean;
  localized?: boolean;
  schedule?: unknown;
};

/**
 * The editing state of one document or global, for the pane that shows it: the loaded entry, its lock, languages,
 * schedules and history, and the saves and language actions.
 * The pane calls `load()` once it is set up. `publish` stays with the pane, because a document and a global order its
 * steps differently.
 */
export function useEntryEditor(options: {
  /** The collection or global in the schema. */
  entry: () => Entry | undefined;
  /** The name of the collection or global. */
  name: string;
  api: EntryApi;
  /** Whether the user MAY write the entry. `doc` is `null` while it loads. */
  editable: (doc: Doc | null) => boolean;
  /** What the jobs of the entry belong to, or `undefined` while it has nothing to publish. */
  scheduleTarget: (doc: Doc | null) => JobTarget | undefined;
  /** MUST run after every write. `gone`: the write deleted the entry. */
  written: (gone?: boolean) => void;
  /** A document without an id: it has no lock, languages or schedules until its first save. */
  isNew?: () => boolean;
  /** The values the form of a new document starts with. */
  blank?: () => Doc;
  /** Completes a loaded entry before the form shows it. */
  prepare?: (doc: Doc) => Promise<Doc>;
  /** Runs after a load, to read what belongs to the entry. `stale()` is true once a later load started. */
  loaded?: (stale: () => boolean) => void;
}) {
  const { api, written } = options;
  const isNew = () => options.isNew?.() ?? false;
  const { locale, locales, defaultLocale } = useLocale();
  const { flush } = usePendingEdits();

  // `doc` is the latest saved entry. `initial` is what the form shows; a draft save leaves it, so typing goes on.
  const doc = ref<Doc | null>(null);
  const initial = ref<Doc>({});
  // Why the entry did not load. Without it and without `doc`, the entry is loading.
  const failure = ref("");
  // Why an action outside the form failed.
  const error = ref("");

  const drafts = computed(() => options.entry()?.drafts !== false);
  // The Published view shows the live version. An edit there would replace the pending draft, so the form is inert.
  const published = computed(() => drafts.value && usePerspective().perspective === "published");
  const editable = computed(() => options.editable(doc.value));
  // One editor at a time: the form is inert while someone else holds the lock.
  const lock = useLock({
    claim: api.lock,
    release: api.unlock,
    active: () => !isNew() && !published.value && editable.value,
    onRegain: load,
  });
  const readOnly = computed(() => published.value || !editable.value || !!lock.holder.value);

  const tr = useTranslations(
    options.entry,
    options.name,
    api,
    () => !isNew(),
    () => doc.value,
  );
  const languages = computed(() =>
    tr.localized.value && tr.loaded.value ? tr.status.value : undefined,
  );

  // Scheduling needs drafts and the right to write.
  const scheduleTarget = computed(() =>
    options.entry()?.schedule && drafts.value && editable.value
      ? options.scheduleTarget(doc.value)
      : undefined,
  );
  const schedulable = computed(() => !!scheduleTarget.value);
  const schedules = useSchedules(
    () => scheduleTarget.value,
    () => tr.active.value,
  );
  const scheduling = ref(false);

  function show(d: Doc) {
    doc.value = d;
    initial.value = d;
  }

  // Loads the entry in the active language. A later load wins, so a quick language switch shows the last one.
  // An error shows in place of the entry. With an entry on show, it goes to the caller.
  let loads = 0;
  async function load() {
    const at = ++loads;
    failure.value = "";
    if (isNew()) {
      doc.value = {};
      initial.value = options.blank?.() ?? {};
      return;
    }

    try {
      const found = await api.find(tr.read());
      const d = options.prepare ? await options.prepare(found) : found;
      if (at !== loads) return;
      show(d);
    } catch (e) {
      if (at !== loads) return;
      if (doc.value) throw e;
      failure.value = errorMessage(e);
      return;
    }

    tr.refresh();
    options.loaded?.(() => at !== loads);
  }

  // The history replaces the form. Pending edits save first, so a restore cannot be overwritten by them.
  const history = ref(false);
  async function openHistory() {
    await flush();
    history.value = true;
  }

  async function restoreVersion(version: string) {
    await api.restoreVersion(version);
    history.value = false;
    await load();
    written();
  }

  // The form unmounts meanwhile, so no edit lands in the wrong language. The history is per language, so it closes.
  watch(tr.active, () => {
    doc.value = null;
    history.value = false;
    load();
  });

  // A write sends the `updatedAt` it builds on, so a newer save of someone else answers 409.
  const saveOptions = () => ({
    ...tr.write(),
    updatedAt: doc.value?.updatedAt as string | undefined,
  });

  async function save(data: Data<Fields>) {
    show(await api.save(data, saveOptions()));
    written();
  }

  async function saveDraft(data: Data<Fields>) {
    // The first save of a language creates its row.
    const first = languages.value?.active === "missing";

    doc.value = await api.saveDraft(data, saveOptions());
    if (first) tr.refresh();
    written();
  }

  async function unpublish() {
    show(await api.unpublish(saveOptions()));
    tr.refresh();
    written();
  }

  async function discard() {
    const kept = await api.discard(tr.write());
    if (kept) {
      show(kept);
      tr.refresh();
    }
    written(!kept);
  }

  // A language action saves the pending edit first, so no autosave lands after it.
  // `action` returns `true` when it deleted the entry.
  async function translate(action: () => Promise<boolean | void>) {
    error.value = "";

    try {
      await flush();
      const gone = await action();
      written(gone === true);
    } catch (e) {
      if (e instanceof DeletionCancelled) return;

      error.value = errorMessage(e);
    }
  }

  const copy = (from: string, to: string) =>
    translate(async () => {
      await tr.copy(from, to);
      if (to === tr.active.value) await load();
      else await tr.refresh();
    });

  const removeLocale = (l: string) =>
    translate(async () => {
      await tr.remove(l);
      // The active language is gone: the switch loads the default one.
      locale.value = defaultLocale.value;
    });

  const setStructure = (sync: SyncChoice) =>
    translate(async () => {
      await tr.setStructure(sync);
      await load();
    });

  const discardAll = () =>
    translate(async () => {
      const gone = (await tr.discardAll()) === null;
      if (!gone) await load();
      return gone;
    });

  return {
    doc,
    initial,
    failure,
    error,
    drafts,
    editable,
    readOnly,
    lock,
    tr,
    languages,
    locales,
    defaultLocale,
    schedules,
    schedulable,
    scheduling,
    history,
    load,
    show,
    saveOptions,
    save,
    saveDraft,
    unpublish,
    discard,
    openHistory,
    restoreVersion,
    copy,
    removeLocale,
    setStructure,
    discardAll,
  };
}
