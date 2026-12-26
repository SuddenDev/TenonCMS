import { onScopeDispose } from "vue";

type OpenDoc = {
  name: string;
  id: () => string;
  /** Saves the pending edits and takes no more. `false`: an edit is left that did not save. */
  hold: () => Promise<boolean>;
  /** Takes edits again. `changed`: shows the stored document first. */
  release: (changed: boolean) => Promise<void>;
};

const open = new Set<OpenDoc>();

/** Registers the document of a pane for the lifetime of the calling scope, so a write next to it can hold its form. */
export function registerOpenDoc(doc: OpenDoc) {
  open.add(doc);
  onScopeDispose(() => open.delete(doc));
}

/**
 * Holds every open form of a document while something else writes it, such as a drag in a list. Without it, the form
 * would lose its edits or write its old values over the change.
 * @returns `saved`: `false` when a form has edits it could not save, and nothing SHOULD be written then. `release()`
 * MUST run at the end.
 */
export async function holdDoc(name: string, id: string) {
  const docs = [...open].filter((doc) => doc.name === name && doc.id() === id);
  const saved = (await Promise.all(docs.map((doc) => doc.hold()))).every(Boolean);
  return {
    saved,
    release: async (changed: boolean) => {
      await Promise.all(docs.map((doc) => doc.release(changed)));
    },
  };
}
