import { ref, shallowRef, watch } from "vue";
import type { Collection } from "@core/schema";
import { client, errorMessage } from "@/shared/api";
import { useScheduledByDoc } from "@/modules/documents/composables/useScheduledByDoc";
import type { Doc } from "@/modules/documents/fields/fields";

/** What one load of the table reads: the `find` and `count` options, and the page they show. */
export type TableRequest = { find: object; count: object; page: number; pageSize: number };

/**
 * The rows of one table page, their total, their scheduled jobs and the selected rows. A change of the request clears
 * the selection and loads again; a newer load wins. A page past the last one, e.g. after a delete, calls `toPage()`
 * with the last page. Nothing loads until `ready()`, e.g. while the default order is unknown. `prepare()` gets the new
 * rows before they show and loads what belongs to them. The function it returns runs together with their change. It MUST
 * NOT reject.
 */
export function useTableRows(
  name: string,
  collection: () => Collection,
  request: () => TableRequest,
  toPage: (page: number) => void,
  ready: () => boolean = () => true,
  prepare: (docs: Doc[]) => Promise<() => void> = async () => () => {},
) {
  const rows = shallowRef<Doc[]>([]);
  const total = ref(0);
  const loading = ref(true);
  const failure = ref("");
  const selected = ref<string[]>([]);
  const { scheduled, refresh } = useScheduledByDoc(name, collection);

  let loads = 0;
  async function load() {
    const at = ++loads;
    loading.value = true;
    const { find, count, page, pageSize } = request();
    refresh();

    try {
      const [docs, matching] = await Promise.all([
        client.find(name, find as never) as Promise<Doc[]>,
        client.count(name, count as never),
      ]);
      if (at !== loads) return;

      const pages = Math.max(1, Math.ceil(matching / pageSize));
      if (!docs.length && page > pages) return toPage(pages);

      const show = await prepare(docs);
      if (at !== loads) return;

      rows.value = docs;
      show();
      total.value = matching;
      failure.value = "";
    } catch (e) {
      if (at === loads) failure.value = errorMessage(e);
    } finally {
      if (at === loads) loading.value = false;
    }
  }

  watch(
    () => (ready() ? JSON.stringify(request()) : undefined),
    (json) => {
      if (json === undefined) return;
      selected.value = [];
      void load();
    },
    { immediate: true },
  );

  return { rows, total, loading, failure, selected, scheduled, load };
}
