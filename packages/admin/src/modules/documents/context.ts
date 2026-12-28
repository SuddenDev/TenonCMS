import type { InjectionKey, Ref } from "vue";
import type { RouteLocationRaw } from "vue-router";

/** Reloads what the view around a document shows: the list. Document panes call it after a save or delete. */
export const reloadKey: InjectionKey<() => void> = Symbol("reload");

/** Keeps the pane of a new document when the route switches to the id from its first draft save, so typing goes on. */
export const keepPaneKey: InjectionKey<(id: string) => void> = Symbol("keepPane");

/** Opens a referenced document in a pane to the right. Provided only in the pane layout. */
export const openRefKey: InjectionKey<(collection: string, id: string) => void> = Symbol("openRef");

/** Dot path of the field to focus. The matching `FieldInput` scrolls to its input, focuses it and clears the path. */
export const focusKey: InjectionKey<Ref<string | null>> = Symbol("focus");

/** The document or global that holds the form's fields, for the server loaders of custom fields. A new document has no `id`. */
export type Owner = { collection: string; id?: string } | { global: string };
export const ownerKey: InjectionKey<Readonly<Ref<Owner>>> = Symbol("owner");

/**
 * The structure state of the form's document. `synced`: one structure in every language. `untranslated`: ids of saved items
 * without a value of their own in the active language.
 */
export type StructureState = { synced: boolean; untranslated: Set<string> };
export const structureKey: InjectionKey<Readonly<Ref<StructureState>>> = Symbol("structure");

/**
 * Provided by the collection view: where a document pane's way back to the table leads, with the table's query. `undefined`
 * when the collection shows its list as a pane.
 */
export const tableBackKey: InjectionKey<Readonly<Ref<RouteLocationRaw | undefined>>> =
  Symbol("tableBack");

/** Shows the collection in the other view and remembers it in this browser. */
export type ChangeView = (view: "pane" | "table") => void;

/** Provided by the collection view. `undefined` when the collection fixes its view, and on a small screen. */
export const changeViewKey: InjectionKey<Readonly<Ref<ChangeView | undefined>>> =
  Symbol("changeView");
