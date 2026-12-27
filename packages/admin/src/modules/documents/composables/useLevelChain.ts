import { ref, watch } from "vue";
import type { Collection } from "../../../../../core/src/schema";
import { client } from "@/shared/api";
import { titleField } from "@/modules/documents/fields";

/** One document on the way from the top level to a level. */
export type LevelStep = { id: string; title: string };

// A chain deeper than this is cut at the top. It ends a stored cycle, too.
const MAX_DEPTH = 20;

/**
 * The documents from the top level down to `parent()`, last the parent itself: one pane each. It walks the parent field
 * up, one read per step, in the list's language. A newer walk wins.
 * @returns `steps`: empty on the top level. A path seen before or given to `learn()` shows at once, and the walk then
 * refreshes it. While a walk to an unknown level runs, `loading` is true and `steps` holds the parent alone, without a
 * title. `missing`: the parent could not be read, and `steps` holds it the same way. `learn(path)`: the path to a level
 * that opens next, so the panes on it stay mounted.
 */
export function useLevelChain(
  name: string,
  collection: () => Collection | undefined,
  parent: () => string | undefined,
  read: () => { locale?: string; fallback?: boolean },
) {
  const steps = ref<LevelStep[]>([]);
  const loading = ref(false);
  const missing = ref(false);
  let walks = 0;

  // The paths seen so far, by the id of their last document.
  const paths = new Map<string, LevelStep[]>();
  function learn(path: LevelStep[]) {
    path.forEach((step, i) => paths.set(step.id, path.slice(0, i + 1)));
  }

  async function walk() {
    const entry = collection();
    const start = parent();
    const at = ++walks;
    if (!entry?.nested || !start) {
      steps.value = [];
      loading.value = missing.value = false;
      return;
    }

    const known = paths.get(start);
    steps.value = known ?? [{ id: start, title: "" }];
    loading.value = !known;
    missing.value = false;

    const found: LevelStep[] = [];
    const seen = new Set<string>();
    try {
      for (let id: unknown = start; typeof id === "string" && id && !seen.has(id);) {
        if (found.length >= MAX_DEPTH) break;
        seen.add(id);
        const doc = await client.findById(name as never, id, {
          populate: false,
          ...read(),
        } as never);
        found.unshift({ id, title: String(doc[titleField(entry)] || "") });
        id = doc[entry.nested.parent];
      }
      if (at !== walks) return;
      learn(found);
      steps.value = found;
      loading.value = false;
    } catch {
      if (at !== walks) return;
      loading.value = false;
      missing.value = !found.length;
      if (found.length) steps.value = found;
    }
  }

  watch(() => [parent(), JSON.stringify(read())], walk, { immediate: true });
  return { steps, loading, missing, learn, refresh: walk };
}
