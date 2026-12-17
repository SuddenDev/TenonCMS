import type { Locale, OrderKey, QueryOptions, ReadOptions, Schema } from "../../schema/index.ts";
import type { ImportMode } from "../../transfer/format.ts";
import type { CollectionFields, Collections } from "./schema.ts";

/** Options of `createClient()`. */
export type ClientOptions = {
  /** Origin of the host app, e.g. `https://example.com`. Defaults to the current origin. */
  baseUrl?: string;
  /** Custom `fetch`, e.g. one that forwards cookies. Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /**
   * An API key, sent as `x-api-key` on every request. The client then acts as the key, within its permissions. For
   * server code only: a key MUST NOT reach a browser.
   */
  apiKey?: string;
  /**
   * Sends equal reads of collections and globals once and keeps the answer until the client writes. Only for a client
   * that lives as long as one page request. Defaults to `true` in `createRequestClient()`, else to `false`.
   */
  shareReads?: boolean;
};

/** Options of `find` and `findOne` for collection `K`. */
export type FindOptions<C extends { schema: Schema }, K extends keyof Collections<C>> = ReadOptions<
  Collections<C>,
  CollectionFields<C, K>,
  true,
  Locale<C>
> &
  QueryOptions<CollectionFields<C, K>, OrderKey<Collections<C>[K]>>;

/** Options of `client.media.upload()`. */
export type UploadOptions = {
  /** Folder to upload into, e.g. `blog/2026`. Default: the root. */
  folder?: string;
  /** Name of the file. Default: `file.name`. */
  filename?: string;
  /** Called after each finished part with the bytes uploaded so far. */
  onProgress?(progress: { loaded: number; total: number }): void;
  /** Aborts the upload. Parts in storage are dropped. */
  signal?: AbortSignal;
};

/** Options of `client.import()`. See `cms.import()` for `mode`. */
export type ImportOptions = Pick<UploadOptions, "onProgress" | "signal"> & {
  mode?: ImportMode;
  /** Leaves out the content of collections and globals that the schema there does not have. */
  skipUnknown?: boolean;
};
