import { useStorage } from "@vueuse/core";
import { computed, type WritableComputedRef } from "vue";
import { PAGE_SIZE, PAGE_SIZES } from "@/shared/components/data-table/data-table";

/**
 * The page size the editor picked last in this browser, shared by every table. A stored value that is not one of
 * `PAGE_SIZES` reads as `PAGE_SIZE`.
 */
export function usePageSize(): WritableComputedRef<number> {
  const stored = useStorage("tenon-table-page-size", PAGE_SIZE, undefined, { onError: () => {} });
  return computed({
    get: () => (PAGE_SIZES.includes(stored.value as never) ? stored.value : PAGE_SIZE),
    set: (size) => (stored.value = size),
  });
}
