import { ref, watch } from "vue";
import type { Collection } from "../../../../../core/src/schema";
import { client } from "@/shared/api";
import { titleField } from "@/modules/documents/fields";

/** One document on the way from the top level to a level. */
export type LevelStep = { id: string; title: string };

// A chain deeper than this is cut at the top. It ends a stored cycle, too.
const MAX_DEPTH = 20;

/**
 * The documents from the top level down to `parent()`, last the parent itself, for the breadcrumb of a level. It walks
 * the parent field up, one read per step, in the list's language. A newer walk wins.
 * @returns `steps`: empty on the top level, and while a walk to a level outside the known path runs. A level on the known
 * path, as when a crumb opens it, has its steps at once. `loading`: whether such a walk runs. `missing`: the parent
 * could not be read.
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

  async function walk() {
    const entry = collection();
    const start = parent();
    const at = ++walks;
    if (!entry?.nested || !start) {
      steps.value = [];
      loading.value = missing.value = false;
      return;
    }

    const known = steps.value.findIndex((step) => step.id === start);
    steps.value = steps.value.slice(0, known + 1);
    loading.value = known < 0;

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
      steps.value = found;
      loading.value = missing.value = false;
    } catch {
      if (at !== walks) return;
      steps.value = found;
      loading.value = false;
      missing.value = !found.length;
    }
  }

  watch(() => [parent(), JSON.stringify(read())], walk, { immediate: true });
  return { steps, loading, missing, refresh: walk };
}
