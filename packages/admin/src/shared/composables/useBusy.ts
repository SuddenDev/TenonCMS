import { ref } from "vue";
import { errorMessage } from "@/shared/api";

/**
 * Runs one action at a time and keeps the message of its failure for the form to show.
 * `run()` clears `error`, never throws, and ignores a call while another action runs.
 * @param message The text of a failure. An empty text shows nothing, e.g. for a passkey prompt the user closed.
 */
export function useBusy(message: (e: unknown) => string = errorMessage) {
  const busy = ref(false);
  const error = ref("");

  async function run(action: () => Promise<unknown>): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = "";
    try {
      await action();
    } catch (e) {
      error.value = message(e);
    } finally {
      busy.value = false;
    }
  }

  return { busy, error, run };
}
