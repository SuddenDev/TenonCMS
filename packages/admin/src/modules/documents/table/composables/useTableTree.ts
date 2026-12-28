import { useStorage } from "@vueuse/core";
import { computed, type Ref, shallowRef } from "vue";
import type { Collection } from "@core/schema";
import { client, errorMessage } from "@/shared/api";
import { useNestedCounts } from "@/modules/documents/levels/composables/useNestedCounts";
import { levelWhere } from "@/modules/documents/levels/nested";
import type { Doc } from "@/modules/documents/fields/fields";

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
 * `prepare(docs)` MUST run before `docs` become `top`. It reads the expanded levels in them again, as far as they were
 * loaded, and counts their nested documents. The function it returns puts these levels on show.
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
        // The levels load in separate requests, so a moved document MAY be in two of them.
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

  const loaded = (parent: string) => levels.value.get(parent)?.docs ?? [];
  // A level loads from its start each time, so its parts always fit together. A newer load of the same level wins.
  const loads = new Map<string, number>();
  type Found = Map<string, { level: Level; at: number }>;

  /** Reads the level of `parent` and the expanded levels in it into `found`. A failure is part of the level. */
  async function readLevel(parent: string, limit: number, found: Found): Promise<void> {
    const at = (loads.get(parent) ?? 0) + 1;
    loads.set(parent, at);
    try {
      // One more than it shows tells whether there is a rest.
      const docs = (await client.find(name, {
        ...read(),
        where: levelWhere(collection().nested, parent),
        limit: limit + 1,
      } as never)) as Doc[];
      const level = { docs: docs.slice(0, limit), more: docs.length > limit };
      found.set(parent, { level, at });
      await readOpen(level.docs, found);
    } catch (e) {
      const failure = errorMessage(e);
      found.set(parent, { level: { docs: loaded(parent), more: false, failure }, at });
    }
  }
  const readAgain = (id: string, found: Found) =>
    readLevel(id, Math.max(loaded(id).length, CHUNK), found);
  const readOpen = (docs: Doc[], found: Found) =>
    Promise.all(docs.filter((d) => isOpen(d.id)).map((d) => readAgain(d.id, found)));

  /** Counts `docs` and the documents in `found`, so the rows and their buttons show at once. */
  const count = (docs: Doc[], found: Found) =>
    refresh([
      ...new Set([...docs, ...[...found.values()].flatMap((f) => f.level.docs)].map((d) => d.id)),
    ]);
  function show(found: Found) {
    const next = new Map(levels.value);
    for (const [parent, { level, at }] of found)
      if (loads.get(parent) === at) next.set(parent, level);
    levels.value = next;
  }

  async function prepare(docs: Doc[]): Promise<() => void> {
    const found: Found = new Map();
    await readOpen(docs, found);
    await count(docs, found);
    return () => show(found);
  }
  async function load(parent: string, limit: number) {
    const found: Found = new Map();
    await readLevel(parent, limit, found);
    await count(rows.value, found);
    show(found);
  }
  const again = (id: string) => load(id, Math.max(loaded(id).length, CHUNK));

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
      set: (docs) => {
        const level = { ...levels.value.get(parent)!, docs };
        levels.value = new Map(levels.value).set(parent, level);
      },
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
    prepare,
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
