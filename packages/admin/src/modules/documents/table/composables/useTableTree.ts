import { useStorage } from "@vueuse/core";
import { computed, type Ref, shallowRef } from "vue";
import type { Collection } from "../../../../../../core/src/schema";
import { client } from "@/shared/api";
import { useNestedCounts } from "@/modules/documents/composables/useNestedCounts";
import { levelWhere } from "@/modules/documents/nested";

type Doc = Record<string, any>;
type Level = { docs: Doc[]; more: boolean; failure?: string };

/** The row below the documents of a level that still loads, failed to load or has more. `level` is its depth. */
export type LevelTail = {
  parent: string;
  level: number;
  state: "loading" | "failed" | "more";
  failure?: string;
};

// The nested documents one request reads.
const CHUNK = 50;

/**
 * The tree of a nested collection in the table. `top` holds the rows of the page. An expanded row shows the documents
 * nested in it, loaded in chunks, to any depth. The browser tab remembers the expanded rows. `read`: the order,
 * `populate` and language of every level. `flat()`: the table lists matches of every level, so nothing expands.
 *
 * `reload()` MUST run after each load of `top`. It reads the levels on show again, as far as they were loaded.
 */
export function useTableTree(
  name: string,
  collection: () => Collection,
  top: Ref<Doc[]>,
  read: () => { sort: string; populate: object | false; locale?: string; fallback?: boolean },
  flat: () => boolean,
) {
  const open = useStorage<string[]>(`tenon-table-open:${name}`, [], sessionStorage, {
    onError: () => {},
  });
  const levels = shallowRef(new Map<string, Level>());
  const { counts, refresh } = useNestedCounts(name, collection, () => {
    const { locale, fallback } = read();
    return locale ? { locale, fallback } : {};
  });
  const active = () => !!collection().nested && !flat();
  const isOpen = (id: string) => active() && open.value.includes(id);

  const tree = computed(() => {
    const docs: Doc[] = [];
    const places = new Map<string, { level: number; parent?: string }>();
    const tails = new Map<string, LevelTail[]>();

    function add(list: Doc[], level: number, parent?: string) {
      for (const doc of list) {
        // While levels load one after another, a moved document MAY be in two of them.
        if (places.has(doc.id)) continue;
        docs.push(doc);
        places.set(doc.id, { level, parent });
        if (!isOpen(doc.id)) continue;

        const nested = levels.value.get(doc.id);
        if (nested) add(nested.docs, level + 1, doc.id);
        const state = tailOf(nested);
        const last = docs.at(-1)!.id;
        if (state)
          tails.set(last, [
            ...(tails.get(last) ?? []),
            { parent: doc.id, level: level + 1, state, failure: nested?.failure },
          ]);
      }
    }
    add(top.value, 0);
    return { docs, places, tails };
  });
  const rows = computed(() => tree.value.docs);

  function put(parent: string, level: Level) {
    levels.value = new Map(levels.value).set(parent, level);
  }
  const countRows = () => void refresh(rows.value.map((d) => d.id));

  const loaded = (parent: string) => levels.value.get(parent)?.docs ?? [];
  // A level loads from its start each time, so its parts always fit together. A newer load of the same level wins.
  const loads = new Map<string, number>();
  async function load(parent: string, limit: number): Promise<void> {
    const at = (loads.get(parent) ?? 0) + 1;
    loads.set(parent, at);
    try {
      // One more than it shows tells whether there is a rest.
      const found = (await client.find(name, {
        ...read(),
        where: levelWhere(collection().nested, parent),
        limit: limit + 1,
      } as never)) as Doc[];
      if (loads.get(parent) !== at) return;

      const docs = found.slice(0, limit);
      put(parent, { docs, more: found.length > limit });
      countRows();
      await loadOpen(docs);
    } catch (e) {
      if (loads.get(parent) !== at) return;
      put(parent, { docs: loaded(parent), more: false, failure: (e as Error).message });
    }
  }

  const again = (id: string) => load(id, Math.max(loaded(id).length, CHUNK));
  const loadOpen = (docs: Doc[]) =>
    Promise.all(docs.filter((d) => isOpen(d.id)).map((d) => again(d.id)));

  function reload() {
    countRows();
    void loadOpen(top.value);
  }

  function expand(id: string) {
    if (!open.value.includes(id)) open.value = [...open.value, id];
  }
  function toggle(id: string) {
    if (!isOpen(id)) {
      expand(id);
      return void again(id);
    }
    open.value = open.value.filter((o) => o !== id);
  }

  /** The loaded documents next to `doc`, in the level it sits in. Setting them reorders that level. */
  function siblings(doc: Doc): Ref<Doc[]> {
    const parent = tree.value.places.get(doc.id)?.parent;
    if (!parent) return top;
    return computed({
      get: () => loaded(parent),
      set: (docs) => put(parent, { ...levels.value.get(parent)!, docs }),
    });
  }

  return {
    rows,
    counts,
    levelOf: (doc: Doc) => tree.value.places.get(doc.id)?.level ?? 0,
    tailsAfter: (doc: Doc) => tree.value.tails.get(doc.id) ?? [],
    isOpen,
    expand,
    toggle,
    more: (id: string) => void load(id, loaded(id).length + CHUNK),
    retry: (id: string) => void again(id),
    reload,
    siblings,
    parentOf: (doc: Doc) => tree.value.places.get(doc.id)?.parent,
    /** The document has nested ones that the table does not show. */
    isClosed: (doc: Doc) => active() && !!counts.value[doc.id] && !isOpen(doc.id),
  };
}

function tailOf(level: Level | undefined): LevelTail["state"] | undefined {
  if (!level) return "loading";
  if (level.failure) return "failed";
  return level.more ? "more" : undefined;
}
