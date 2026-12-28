import { ref } from "vue";
import { client, type Perspective, errorMessage } from "@/shared/api";
import { usePendingEdits } from "./usePendingEdits";

const switching = ref(false);
const error = ref("");

/** The value of the `tenon-preview` cookie, or `null` when it is not set. */
export function readPerspective(): Perspective | null {
  const value = document.cookie.match(/(?:^|;\s*)tenon-preview=([^;]*)/)?.[1];
  return value === "drafts" || value === "published" ? value : null;
}

/**
 * Whether the admin reads drafts or published documents. `set()` saves pending edits, asks before it drops an edit that
 * is left, and reloads the page to read everything again.
 */
export function usePerspective() {
  const perspective = readPerspective() ?? "drafts";
  async function set(p: Perspective) {
    if (p === perspective || switching.value) return;
    switching.value = true;
    error.value = "";
    try {
      if (!(await usePendingEdits().leave())) return;
      await client.preview.enter(p);
      location.reload();
    } catch (e) {
      error.value = errorMessage(e);
    } finally {
      switching.value = false;
    }
  }
  return { perspective, set, switching, error };
}
