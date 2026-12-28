import { useElementVisibility } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { errorMessage, untypedClient } from "@/shared/api";
import type { Doc } from "@/modules/documents/fields/fields";

const CHUNK = 50;

/**
 * The documents of one level of collection `name`. The server filters and sorts them, and they load in chunks: the
 * next one while the end of the list is in view.
 *
 * `options`: the read options of the level. `read`: the part of them that picks the language. `ready`: nothing loads
 * before it returns `true`. `loaded` runs after each load with every document on show.
 *
 * @returns `loading`: the skeleton replaces the rows. `done`: every document of the level is loaded. `failure`: the
 * message of a failed load. `end`: the element after the last row.
 */
export function useLevelRows(
  name: string,
  level: {
    options: () => { where: object };
    read: () => object;
    ready: () => boolean;
    loaded: (docs: Doc[]) => void;
  },
) {
  const docs = ref<Doc[]>([]);
  const loading = ref(true);
  const busy = ref(false);
  const done = ref(false);
  const failure = ref("");

  // A later load wins, so a quick language switch shows the last one. `offset` 0 replaces the rows, any other appends.
  let loads = 0;
  async function loadDocs(offset: number, limit: number) {
    const at = ++loads;
    busy.value = true;
    try {
      const found = await untypedClient.find(name, { ...level.options(), offset, limit });
      if (at !== loads) return;
      docs.value = offset ? [...docs.value, ...found] : found;
      done.value = found.length < limit;
      level.loaded(docs.value);
      failure.value = "";
    } catch (e) {
      if (at === loads) failure.value = errorMessage(e);
    } finally {
      if (at === loads) {
        busy.value = false;
        loading.value = false;
      }
    }
  }

  // The skeleton replaces the rows, because the next ones are others. A load MUST follow.
  // A load on its way is dropped.
  function startOver() {
    loads++;
    loading.value = true;
    docs.value = [];
  }

  // A reload after a save keeps as many rows as are on show, so the list does not shrink under the editor.
  function reload(limit = docs.value.length) {
    return loadDocs(0, Math.max(limit, CHUNK));
  }

  // Another search, filter or language lists other documents, so the list starts over. A reload after a save or a
  // move, or with other columns, keeps the rows on show until the new ones are there.
  const listed = computed(() => JSON.stringify([level.options().where, level.read()]));
  const request = computed(() => (level.ready() ? JSON.stringify(level.options()) : undefined));
  // One watcher, because `startOver()` drops the load on its way and so MUST run before the new one.
  watch(
    [listed, request],
    ([nowListed, nowRequest], [wasListed, wasRequest]) => {
      if (wasListed !== undefined && nowListed !== wasListed) startOver();
      if (nowRequest !== undefined && nowRequest !== wasRequest) void reload(CHUNK);
    },
    { immediate: true },
  );

  // The next chunk loads while the end of the list is in view, again after each chunk until the view is full.
  const end = ref<HTMLElement>();
  const atEnd = useElementVisibility(end);
  watch([atEnd, busy], () => {
    if (atEnd.value && !busy.value && !done.value && !failure.value) {
      void loadDocs(docs.value.length, CHUNK);
    }
  });

  return { docs, loading, done, failure, end, startOver, reload };
}
