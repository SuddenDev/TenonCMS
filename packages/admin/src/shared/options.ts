import type { ClientRegistry } from "@core/admin/browser/lazy-mount.ts";
import type { InjectionKey, Ref, ShallowRef } from "vue";
import type { Router } from "vue-router";
import type { Session } from "./api";
import type { AdminDescriptor, TenonContext, PageDescriptor } from "@core/admin/index.d.ts";
import type { ExtensionData } from "./composables/useExtensionData";
import { requireInject } from "@/shared/utils";

export const registryKey = Symbol() as InjectionKey<ClientRegistry>;
/** Applies the registrations of the signed-in admin: branding and the routes of the custom pages. */
export const configureKey = Symbol() as InjectionKey<(admin: AdminDescriptor) => Promise<void>>;

/** Branding. It comes from `/admin-brand` before sign-in and from the descriptor after. */
export type Branding = Pick<AdminDescriptor, "name" | "logo" | "icon" | "favicon">;
export const optionsKey = Symbol() as InjectionKey<Branding>;

/** The load of the custom page on screen, set by its route view. The page header reads the same data. */
export const pageDataKey = Symbol() as InjectionKey<ShallowRef<ExtensionData<any> | undefined>>;
// `locale` is added where a context is built, so it follows the admin language.
export const tenonKey = Symbol() as InjectionKey<Omit<TenonContext, "locale">>;
export const sessionKey = Symbol() as InjectionKey<{
  user: Ref<Session["user"] | null>;
  /** Reads the session again, e.g. after a sign-in. */
  load: () => Promise<void>;
  signOut: () => Promise<void>;
  /** The server answered 401: the session is gone. Shows the sign-in and stops everything behind it. */
  expire: () => void;
}>;

/** Path of the content views: collections, globals, media and settings. */
export const CONTENT = "/content";

/** Path of a host page. Pages shown in the content menu or on the Settings page sit under `CONTENT`. */
export function pagePath(
  key: string,
  { route = `/${key}`, nav }: Pick<PageDescriptor, "route" | "nav">,
) {
  const prefixes: Record<string, string> = { content: CONTENT, settings: `${CONTENT}/settings` };
  const prefix = prefixes[nav?.display ?? "content"] ?? "";
  return `${prefix}${route}`.replace(/(.)\/$/, "$1");
}

/** Path of a collection's list. */
export const collectionPath = (name: string) =>
  `${CONTENT}/collections/${encodeURIComponent(name)}`;

/** Path of a document. The id `new` is the form of a new document. */
export const documentPath = (collection: string, id: string) =>
  `${collectionPath(collection)}/${encodeURIComponent(id)}`;

/**
 * Path of a global. A global shown on the Settings page opens next to the Settings list.
 * @param global The global's schema entry. Without one, the path is under `CONTENT`.
 */
export function globalPath(name: string, global?: { nav?: { display?: string } }) {
  const prefix = global?.nav?.display === "settings" ? `${CONTENT}/settings` : CONTENT;
  return `${prefix}/globals/${encodeURIComponent(name)}`;
}

/** The absolute URL of an admin page, so links in emails work under a custom admin path. */
export const adminUrl = (router: Router, path: string) =>
  new URL(router.resolve(path).href, location.origin).href;

/** The session of the signed-in user, from `App.vue`. */
export const injectSession = () => requireInject(sessionKey, "the session");

/** The context of the host's components, from `mountAdmin()`. */
export const injectTenon = () => requireInject(tenonKey, "the tenon context");
