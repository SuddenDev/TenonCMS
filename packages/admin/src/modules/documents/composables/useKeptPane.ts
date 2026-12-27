import { provide, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { keepPaneKey } from "@/modules/documents/context";

/**
 * The key of the document pane. It changes with the id in the route, so the pane remounts for another document, but not
 * once for the id a new document got on its first save. Provides `keepPaneKey` for the pane to announce that id.
 */
export function useKeptPane() {
  const route = useRoute();
  const pane = ref(0);
  let kept: string | undefined;
  watch(
    () => route.params.id,
    (id) => {
      if (id === kept) kept = undefined;
      else pane.value++;
    },
  );
  provide(keepPaneKey, (id) => (kept = id));
  return pane;
}
