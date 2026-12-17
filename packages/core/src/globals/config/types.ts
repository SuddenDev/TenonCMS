import type { Nav, Text } from "../../admin/index.d.ts";
import type { Preview } from "../../preview/config/types.ts";
import type { Fields, Layout } from "../../schema/fields/index.ts";
import type { GlobalHooks } from "../../schema/hooks/index.ts";
import type { GlobalAccess } from "../../access/types.ts";

export type Global<F extends Fields = Fields> = Layout & {
  /** Name in the admin. Defaults to the global key. */
  label?: Text;
  /** Short text under the name, e.g. on the Settings page and above the form. */
  description?: Text;
  /** Placement in the admin navigation. Defaults to the sidebar. */
  nav?: Nav;
  /** The fields that make up this global. */
  fields: F;
  /** Template of the global's public URL, usually `'/'`. The host's routes MUST serve it. `preview` defaults to it. See {@link Preview}. */
  permalink?: Preview;
  /** The page of a document in the admin's live preview. Defaults to `permalink`. See {@link Preview}. */
  preview?: Preview;
  /** Enable localization for this global. Default `false`. Fields can be overriden with `localized: false` to selecitvly disable localization. */
  localized?: boolean;
  /**
   * Whether the items of groups, arrays and blocks have the same structure in every locale: which items exist, their
   * order, nesting and block type. Values stay per locale. This is the starting default; editors switch it per
   * document, admins per entry in the **Content structure** settings. Needs `localized`. Default `true`.
   */
  syncStructure?: boolean;
  /** The global keeps a draft next to the published data, saved with `{ draft: true }` and published with `publishGlobal()`. Default `true`. */
  drafts?: boolean;
  /**
   * Editors MAY schedule a publish or an unpublish of the global for a later time. Needs `drafts`. The `update` rule
   * covers it. Default `false`.
   */
  schedule?: boolean;
  /**
   * The most versions kept per global and language. Recording one more deletes the oldest. Use `Infinity` to keep
   * every version. Default `100`.
   */
  maxVersions?: number;
  /**
   * Whether editors MAY pick the global on a page in the visual editor. With `false`, "On this page" leaves it
   * out, and edit mode neither outlines nor opens its bound elements, whatever a page binds with `edit()`. Live
   * preview of unsaved changes still applies. Default `true`.
   */
  visualEditing?: boolean;
  /** Who MAY read and change the global. Default: everyone reads the published global, signed-in users do the rest. See {@link GlobalAccess}. */
  access?: GlobalAccess;
  /** Functions that run on every read and write of this global. Typed only through `defineGlobal()`. */
  hooks?: GlobalHooks<F>;
};
