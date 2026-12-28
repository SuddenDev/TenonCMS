import { useTimeoutFn } from "@vueuse/core";
import { ref } from "vue";

/**
 * Copies a text to the clipboard. `copied` is true for two seconds after a write that the browser confirmed.
 * Every copy button MUST use this, not vueuse's `useClipboard`: after a failed write that one falls back to
 * `execCommand` and reports success unchecked, which is wrong for a key that is shown once.
 * @returns `copy()` rejects when the browser refuses the write.
 */
export function useCopy() {
  const copied = ref(false);
  const { start } = useTimeoutFn(() => (copied.value = false), 2000, { immediate: false });

  async function copy(text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
    copied.value = true;
    start();
  }

  return { copied, copy };
}
