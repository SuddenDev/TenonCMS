import { ref } from "vue";
import type { Collection } from "../../../../../core/src/schema";
import { client } from "@/shared/api";

// The most ids the server counts in one request.
const BATCH = 100;

/**
 * The number of nested documents of each listed document of a nested collection, by id. `refresh(ids)` counts them in
 * the list's language, one request per 100 ids, and replaces the counts. A newer refresh wins. A failed count leaves
 * the old counts, so a badge MAY lag until the next refresh.
 */
export function useNestedCounts(
  name: string,
  collection: () => Collection | undefined,
  read: () => { locale?: string; fallback?: boolean },
) {
  const counts = ref<Record<string, number>>({});
  let refreshes = 0;

  async function refresh(ids: readonly string[]) {
    if (!collection()?.nested) return;
    const at = ++refreshes;
    const batches = Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) =>
      ids.slice(i * BATCH, (i + 1) * BATCH),
    );
    try {
      const found = await Promise.all(
        batches.map((batch) => client.countNested(name as never, batch, read() as never)),
      );
      if (at === refreshes) counts.value = Object.assign({}, ...found);
    } catch {
      // The list works without badges.
    }
  }

  return { counts, refresh };
}
