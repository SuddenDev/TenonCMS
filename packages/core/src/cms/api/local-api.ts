import type { ConflictOptions, DeleteOptions } from "../../errors.ts";
import type { EmailApi } from "../../email/types.ts";
import type { JobsApi } from "../../jobs/types.ts";
import type { ScheduleOptions } from "../../schedule/types.ts";
import type { MediaApi } from "../../schema/hooks/media.ts";
import type {
  ArchiveCheck,
  ArchiveCounts,
  ExportOptions,
  ImportCounts,
  ImportMode,
} from "../../transfer/format.ts";
import type {
  AppliedStructure,
  StructureCounts,
  SyncChoice,
  SyncStructureOptions,
} from "../../content/writes/sync-structure.ts";
import type { Placement } from "../../collections/operations/reorder.operation.ts";
import type { RichtextOutput } from "../../richtext/config/output.ts";
import type { StoredTranslations } from "../../translations/types.ts";

type Options = {
  /** Filters: a plain value, `null` or an object of operators (`eq`, `ne`, `in`, `contains`, `gt`, `gte`, `lt`, `lte`) per key. */
  where?: Record<string, unknown>;
  /** A key, `-key` for descending, or a list of them. Default: newest first, the custom order of an `orderable` collection. */
  sort?: string | readonly string[];
  limit?: number;
  /** The number of matching documents to skip. */
  offset?: number;
  populate?: boolean | object;
  depth?: number;
  select?: Record<string, unknown>;
  /** The locale to read. Default: the default locale. Unlocalized collections ignore it. */
  locale?: string;
  /** Whether a missing value or locale reads as the default locale's. Default: `localization.fallback`. */
  fallback?: boolean;
  /** Adds `alternates`, the URL of each published locale. */
  alternates?: boolean;
  /** Adds `permalink`, the public URL in the read's locale. */
  permalink?: boolean;
  /** Rich text as rendered HTML or as the stored JSON. Default: `richtext.output` of `defineCms()`, else `html`. */
  richtext?: RichtextOutput;
};
/** Options of `publish`. */
type PublishOptions = { locale?: string } & ConflictOptions;
/** Options of `publishGlobal`. */
type PublishGlobalOptions = PublishOptions & {
  /** Publishes the draft of every locale in one transaction: all of them or none. MUST NOT have `locale` or `updatedAt`. */
  all?: boolean;
};
/** Options of `unpublish` and `unpublishGlobal`. */
type UnpublishOptions = { locale?: string } & ConflictOptions;
/** Options of `discard` and `discardGlobal`. */
type DiscardOptions = { locale?: string } & DeleteOptions & {
    /** Drops the shared draft and the draft of every locale. Ignores `locale`. */
    all?: boolean;
  };
type Row = Record<string, any>;

/** Options of `create`, `update` and `setGlobal`. */
export type WriteOptions = {
  /** Saves a draft: the published data stays. Types are checked, but not `required`, the built-in checks, `validate`, `unique` or ids. */
  draft?: boolean;
  /** The locale to write. Default: the default locale. Unlocalized collections ignore it. */
  locale?: string;
};

/** The local API with untyped names and data, as hooks get it. */
export type LocalApi = {
  /** Server-side delivery with the configured adapter. Sends immediately. */
  email: EmailApi;
  find(collection: string, options?: Options): Promise<Row[]>;
  findOne(collection: string, options: Options): Promise<Row | undefined>;
  /** The number of documents that match `where`, under the same rules as `find`. */
  count(
    collection: string,
    options?: Pick<Options, "where" | "locale" | "fallback">,
  ): Promise<number>;
  /**
   * The number of documents inside each of `ids` in a `nested` collection, under the same rules as `find`: `0` for an
   * id with none. Only direct nested documents count.
   */
  countNested(
    collection: string,
    ids: readonly string[],
    options?: Pick<Options, "where" | "locale" | "fallback">,
  ): Promise<Record<string, number>>;
  findById(collection: string, id: string, options?: Options): Promise<Row | undefined>;
  create(collection: string, data: Record<string, unknown>, options?: WriteOptions): Promise<Row>;
  update(
    collection: string,
    id: string,
    data: Record<string, unknown>,
    options?: WriteOptions & ConflictOptions,
  ): Promise<Row | undefined>;
  delete(collection: string, id: string, options?: DeleteOptions): Promise<void>;
  publish(collection: string, id: string, options?: PublishOptions): Promise<Row | undefined>;
  /** Takes a document off the published perspective. A draft stays, or the published data becomes the draft. */
  unpublish(collection: string, id: string, options?: UnpublishOptions): Promise<Row | undefined>;
  /** Queues a publish or an unpublish of a document for a later time. Needs `schedule: true` on the collection. Returns `undefined` if the document does not exist. */
  schedule(
    collection: string,
    id: string,
    options: ScheduleOptions,
  ): Promise<{ id: string } | undefined>;
  discard(collection: string, id: string, options?: DiscardOptions): Promise<Row | undefined>;
  /** Copies a document and every locale into a new draft. Returns `undefined` if the source does not exist. */
  duplicate(collection: string, id: string): Promise<Row | undefined>;
  /** Fills the localized fields of `to` with those of `from`, as a draft. Replaces the pending draft of `to`. */
  copyLocale(
    collection: string,
    id: string,
    locales: { from: string; to: string },
  ): Promise<Row | undefined>;
  /** Deletes the translation of one locale. The default locale and the last locale row stay. */
  removeLocale(collection: string, id: string, locale: string): Promise<Row | undefined>;
  /** Sets whether a document uses one structure in every locale. With `dryRun`, returns the counts per locale. */
  setSyncStructure(
    collection: string,
    id: string,
    sync: SyncChoice,
    options?: SyncStructureOptions,
  ): Promise<Row | StructureCounts | undefined>;
  /** Makes every document of a collection follow it. */
  applySyncStructure(collection: string, options?: { dryRun?: boolean }): Promise<AppliedStructure>;
  /**
   * Puts a document of an `orderable` collection directly before or after another. `sort` first makes the order of
   * that sort the custom order. `false` for a missing document.
   */
  reorder(
    collection: string,
    id: string,
    placement: Placement,
    options?: Pick<Options, "sort" | "locale" | "fallback">,
  ): Promise<boolean>;
  /**
   * The `alternates` of the document whose `permalink` is `url`, or `null` when no document has it. `url` is a public
   * path with the locale prefix of `routing`; its locale is read from the prefix, or from `options.locale`. Only a
   * `permalink` template of top-level fields (`/posts/{slug}`) can be matched.
   */
  alternatesAt(url: string, options?: { locale?: string }): Promise<Record<string, string> | null>;
  getGlobal(name: string, options?: Options): Promise<Row>;
  setGlobal(
    name: string,
    data: Record<string, unknown>,
    options?: WriteOptions & ConflictOptions,
  ): Promise<Row>;
  publishGlobal(name: string, options?: PublishGlobalOptions): Promise<Row>;
  unpublishGlobal(name: string, options?: UnpublishOptions): Promise<Row>;
  /** Queues a publish or an unpublish of a global for a later time. Needs `schedule: true` on the global. */
  scheduleGlobal(name: string, options: ScheduleOptions): Promise<{ id: string }>;
  discardGlobal(name: string, options?: DiscardOptions): Promise<Row>;
  copyGlobalLocale(name: string, locales: { from: string; to: string }): Promise<Row>;
  removeGlobalLocale(name: string, locale: string): Promise<Row>;
  setGlobalSyncStructure(
    name: string,
    sync: SyncChoice,
    options?: SyncStructureOptions,
  ): Promise<Row | StructureCounts | undefined>;
  /**
   * The code defaults of the translations and what each locale stores, without defaults, in the perspective of the
   * call. A normal read fills every text, so it cannot tell a missing text from one that equals the default locale's.
   * Needs the read rule of `translations`. Throws without `localization.translations`.
   */
  getStoredTranslations(): Promise<StoredTranslations>;
  /**
   * All content as a ZIP archive: documents, globals, locales, versions and, unless `media: false`, the media files.
   * `scope: "full"` adds users, accounts, API keys and jobs; sessions are always left out. Only admins, server code
   * and API keys with `read` on `backup` may export.
   */
  export(options?: ExportOptions): Promise<ReadableStream<Uint8Array>>;
  /** What {@link LocalApi.export} with the same options would hold: rows per table, media files and bytes. */
  exportSummary(options?: ExportOptions): Promise<ArchiveCounts>;
  /**
   * Writes an archive of `export()` with its ids and times. Runs no hooks, validation or webhooks, then `afterImport`.
   * `mode`: `merge` (default) overwrites rows with the same id, `missing` only adds new ones, `replace` deletes all
   * content first. A `full` archive needs `replace`, and signs everyone out. `dryRun` checks the archive and writes
   * nothing. An archive with content of collections or globals that the schema does not have is refused, unless
   * `skipUnknown` leaves that content out. Only admins, server code and API keys with `update` on `backup` may import.
   */
  import(
    archive: Blob,
    options: { mode?: ImportMode; dryRun: true; skipUnknown?: boolean },
  ): Promise<ArchiveCheck>;
  import(
    archive: Blob,
    options?: { mode?: ImportMode; dryRun?: false; skipUnknown?: boolean },
  ): Promise<ImportCounts>;
  /**
   * Deletes the stored content of collections and globals that the schema no longer has, with its locale rows and
   * versions. It cannot be undone. Runs no hooks. `dryRun` finds the content and deletes nothing. Only admins, server
   * code and API keys with `update` on `backup` may prune; `read` is enough for a dry run.
   * @returns The rows per `collection:<name>` and `global:<name>`. Empty when there is nothing to prune.
   */
  prune(options?: { dryRun?: boolean }): Promise<Record<string, number>>;
  /** Returns a copy of this API whose reads use the drafts perspective: unpublished documents and pending drafts. */
  withDrafts(): LocalApi;
  /** The job queue. Inside a hook, a queued job joins the write's transaction. */
  jobs: JobsApi;
  /** The media library. Missing without `defineCms({ media })`. */
  media?: MediaApi;
};
