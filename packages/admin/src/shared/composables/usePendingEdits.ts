import { onScopeDispose } from "vue";
import { i18n } from "@/shared/i18n";

// Open forms. Each saves its pending edit and answers whether none is left.
const forms = new Set<() => Promise<boolean>>();

/**
 * Registers a form's flush for the lifetime of the calling scope. It runs before something reads the stored data
 * again or takes the form away, as a switch of the language or the perspective does.
 */
export function registerPendingEdit(flush: () => Promise<boolean>) {
  forms.add(flush);
  onScopeDispose(() => forms.delete(flush));
}

/** The pending edits of every open form. */
export function usePendingEdits() {
  /** Saves them. `false`: an edit is left. */
  async function flush() {
    return (await Promise.all([...forms].map((f) => f()))).every(Boolean);
  }

  /** Saves them and asks before an edit that is left gets dropped. `false`: stay. */
  async function leave() {
    return (await flush()) || confirm(i18n.global.t("common.unsaved"));
  }

  return { flush, leave };
}
