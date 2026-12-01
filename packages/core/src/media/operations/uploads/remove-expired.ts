import { consola } from "consola";
import { afterCommit } from "../../../cms/runtime/transaction.ts";
import type { Core, Inner } from "../../../cms/runtime/types.ts";
import type { Db } from "../../../db/types.ts";
import type { Storage } from "../../storage/types.ts";
import { deleteUpload } from "../../../db/queries/uploads/delete-upload.query.ts";
import { oldestUploadTime } from "../../../db/queries/uploads/oldest-upload-time.query.ts";
import { uploadsCreatedBefore } from "../../../db/queries/uploads/uploads-created-before.query.ts";
import { DAY } from "./upload-row.ts";

const log = consola.withTag("tenon");

/**
 * Aborts uploads older than a day, deletes a file already assembled at their key, and deletes their rows. Such a
 * file has no document: completing a media upload deletes its row in the same transaction. A failure is logged; the
 * row goes anyway. Creating an upload and each tick of the job clock call it.
 */
export async function removeExpired(storage: Storage, db: Db) {
  const expired = await uploadsCreatedBefore(db, Date.now() - DAY);

  for (const row of expired) {
    await storage.abort(row.key, row.adapter_upload_id).catch((e) => log.error(e));
    await storage.delete(row.key).catch((e) => log.error(e));
    await deleteUpload(db, row.id);
  }
}

/** When the oldest unfinished upload expires, in epoch milliseconds, or `null` without one. */
export async function nextUploadExpiry(db: Db) {
  const oldest = await oldestUploadTime(db);
  return oldest === null ? null : oldest + DAY;
}

/**
 * Wakes the job clock after the commit, at the time an upload started at `createdAt` expires. Its tick then removes the
 * upload if no client finished or aborted it.
 */
export function wakeAtExpiry(core: Core, scope: Inner, createdAt: number) {
  afterCommit(scope, async () => core.jobs.wake(createdAt + DAY));
}
