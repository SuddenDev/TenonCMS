import { useStorage } from "@vueuse/core";
import type { Ref } from "vue";

/**
 * The CSV separator the editor typed last in this browser, shared by every export. It holds what was typed: an empty
 * or invalid value exports with the comma (see `csvSeparator`).
 */
export function useCsvSeparator(): Ref<string> {
  return useStorage("tenon-csv-separator", ",", undefined, { onError: () => {} });
}
