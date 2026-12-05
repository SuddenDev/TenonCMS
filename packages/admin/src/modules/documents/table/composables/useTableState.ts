import { refDebounced } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { usePageSize } from "@/shared/composables/usePageSize";
import type { TableColumn } from "@/modules/documents/table/columns";
import { readState, writeState, type TableState } from "@/modules/documents/table/url-state";

/**
 * The order, search, page and filters of a table, held in the route query, and the page size, held in the browser.
 * `update()` starts at the first page again unless it sets the page. `search` is the search box: it follows the query
 * and writes its debounced value back. `orderable` allows the custom order.
 */
export function useTableState(available: () => readonly TableColumn[], orderable: () => boolean) {
  const route = useRoute();
  const router = useRouter();
  const state = computed(() => readState(route.query, available(), orderable()));

  function update(patch: Partial<TableState>) {
    const next = { ...state.value, page: 1, ...patch };
    void router.replace({ query: writeState(route.query, next) });
  }

  const pageSize = usePageSize();
  function resize(size: number) {
    pageSize.value = size;
    update({});
  }

  const search = ref(state.value.q);
  const searched = refDebounced(search, 300);
  watch(searched, (q) => q !== state.value.q && update({ q }));
  watch(
    () => state.value.q,
    (q) => (search.value = q),
  );

  const filtered = computed(() => state.value.filters.length > 0 || state.value.q !== "");
  function clear() {
    search.value = "";
    update({ q: "", filters: [] });
  }

  return { state, update, pageSize, resize, search, filtered, clear };
}
