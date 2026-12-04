import { useStorage } from "@vueuse/core";
import { computed } from "vue";
import type { Collection } from "../../../../../../core/src/schema";
import {
  availableColumns,
  defaultColumns,
  visibleColumns,
} from "@/modules/documents/table/columns";

/**
 * The columns of a collection that the table and the pane list show. The browser remembers them per collection, so
 * both views show the same ones.
 * @returns `visible`: the keys on show, in order. `changed`: whether they differ from the collection's defaults.
 */
export function useTableColumns(name: string, collection: () => Collection) {
  const available = computed(() => availableColumns(collection()));
  const defaults = computed(() => defaultColumns(collection(), available.value));
  // Empty: the collection's defaults.
  const stored = useStorage<string[]>(`tenon-table-columns:${name}`, [], undefined, {
    onError: () => {},
  });
  const columns = computed(() => visibleColumns(stored.value, available.value, defaults.value));
  const visible = computed({
    get: () => columns.value.map((c) => c.key),
    set: (keys: string[]) => (stored.value = keys),
  });
  const changed = computed(
    () =>
      visible.value.join() !==
      visibleColumns([], available.value, defaults.value)
        .map((c) => c.key)
        .join(),
  );
  const reset = () => (stored.value = []);

  return { available, columns, visible, changed, reset };
}
