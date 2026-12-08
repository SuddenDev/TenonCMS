/**
 * Where media files live. Pass one to `defineCms({ media: { storage } })`: `local()` or `s3()`, or your own.
 * An adapter implements exactly one of `partUrl` (the browser uploads to storage) and `putPart` (core streams parts in).
 * Moving or deleting a missing key MUST do nothing.
 */
export type Storage = {
  /** Missing or invalid options, which `defineCms()` lists in its startup error. */
  problems?: string[];
  /** Default part size in bytes. */
  partSize: number;
  /** Starts a multipart upload of `parts` parts. Both are unknown when core writes a stream, e.g. an export. */
  createUpload(
    key: string,
    info: { size?: number; mimeType: string; parts?: number },
  ): Promise<{ uploadId: string }>;
  /** Direct uploads (S3): a presigned URL the browser PUTs part `n` to. */
  partUrl?(key: string, uploadId: string, n: number, expiresIn: number): Promise<string>;
  /**
   * Proxied uploads (local): core streams part `n` into the adapter. `maxBytes` is the upload's part size, so part `n`
   * starts at `(n - 1) * maxBytes`. The adapter MUST stop writing at `maxBytes`.
   */
  putPart?(
    key: string,
    uploadId: string,
    n: number,
    body: ReadableStream<Uint8Array>,
    maxBytes: number,
  ): Promise<{ etag: string }>;
  /**
   * Whether the adapter keeps the parts of a proxied upload itself, like `local()`. Core then completes an upload
   * without the ETags. Without it, core asks the caller for every part with its ETag before it calls `complete()`.
   */
  keepsParts?: boolean;
  /** Assembles the parts into the file at `key`. Returns its real size. `parts` MAY be empty with `keepsParts`. */
  complete(
    key: string,
    uploadId: string,
    parts: { n: number; etag: string }[],
  ): Promise<{ size: number }>;
  /** Drops an unfinished upload. */
  abort(key: string, uploadId: string): Promise<void>;
  /** The file, or bytes `start` to `end` (inclusive) of it. `size` is the size of the whole file. `undefined` for a missing key. */
  get(
    key: string,
    range?: { start: number; end: number },
  ): Promise<{ body: ReadableStream<Uint8Array>; size: number } | undefined>;
  /** Writes a small file in one go, e.g. a rendered variant. */
  put(key: string, data: Uint8Array, mimeType: string): Promise<void>;
  /** Every key that starts with `prefix`, in any order. Core lists `.variants/<key>/` to find a file's variants. */
  list(prefix: string): Promise<string[]>;
  /** Moves the file at `from` to `to`. */
  move(from: string, to: string): Promise<void>;
  /** Deletes the file at `key`. */
  delete(key: string): Promise<void>;
  /**
   * Direct downloads (S3): a presigned URL that downloads `key` as `filename`. Without it, core streams the file. An
   * export uses it, so a host's response size limit does not apply.
   */
  downloadUrl?(key: string, filename: string, expiresIn: number): Promise<string>;
  /** The public URL of a file. */
  url(key: string): string;
};

/** A key as a URL path: each segment encoded. */
export const encodeKey = (key: string) => key.split("/").map(encodeURIComponent).join("/");
