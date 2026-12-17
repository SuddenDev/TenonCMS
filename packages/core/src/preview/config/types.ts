import type { LocalApi } from "../../cms/api/local-api.ts";
import type { RichtextOutput } from "../../richtext/config/output.ts";

/**
 * Where the live preview opens a document, relative to the site origin.
 * - A template with `{dot.path}` placeholders. A placeholder walks into groups and through one relation, whose
 *   target is read with `findById`. A value that is missing or empty means no preview.
 * - A function of the unsaved form state and `{ cms, locale }`, the local API and the document's locale. `null` means no preview for this document.
 * @example
 * permalink: '/posts/{slug}'
 * permalink: '/{category.slug}/{slug}'
 * permalink: (doc) => (doc.slug ? `/posts/${doc.slug}` : null)
 */
export type Preview =
  | string
  | ((
      doc: Record<string, unknown>,
      ctx: { cms: LocalApi; locale?: string },
    ) => string | null | Promise<string | null>);

/**
 * The rich text of a draft as HTML, by its dot path in the draft's `data`, and the output of reads by default. It
 * travels next to `data`. HTML inside `data` MUST NOT be trusted, because content can hold any key.
 */
export type DraftRichtext = { output: RichtextOutput; html: Record<string, string> };

/** Unsaved form state by `<collection>:<id>`. Globals are keyed `<name>:`. */
export type Drafts = Record<string, Record<string, unknown>>;

/** A document or, with an empty `id`, a global. */
export type DocumentRef = { collection: string; id: string };
/** Stops what a call started. */
export type Unsubscribe = () => void;

/** The collections and globals with `visualEditing: false`, whose bound elements edit mode leaves alone. */
export type Excluded = { collections: string[]; globals: string[] };

/** Messages between the admin and the site, sent with `postMessage`. The admin's `mode` carries `exclude`. */
export type PreviewMessage =
  | { type: "ready" }
  | {
      type: "draft";
      collection: string;
      id: string;
      data: Record<string, unknown>;
      /** The locale of the edited document. A draft applies only to page data of the same locale. */
      locale?: string;
      richtext?: DraftRichtext;
    }
  | { type: "mode"; edit: boolean; exclude?: Excluded }
  | { type: "highlight"; collection: string | null; id: string | null }
  | { type: "edit"; collection: string; id: string; path: string }
  | { type: "url"; href: string }
  | { type: "documents"; documents: DocumentRef[] }
  | { type: "saved"; collection: string; id: string; locale?: string };

/** Options of `preview()`. */
export type PreviewOptions = {
  /**
   * Re-renders the page on a `saved` message: fetches the current URL and morphs `<body>` and the title.
   * Server-rendered sites without client data (Astro) need it. Defaults to `false`.
   */
  morph?: boolean;
  /**
   * The admin path, for the bars' links. Its origin is the only one the live preview trusts, so an admin on another
   * origin needs a full URL, like `https://cms.example.com/admin`. The admin bar calls the CMS API on that origin,
   * with its cookies. `false` renders no admin bar. Defaults to `/admin`.
   */
  admin?: string | false;
};
