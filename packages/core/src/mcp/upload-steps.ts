import { HTTPException } from "hono/http-exception";
import type { Core, Scope } from "../cms/runtime/types.ts";
import { complete } from "../media/operations/uploads/complete.operation.ts";
import { createSigned } from "../media/operations/uploads/create-signed.operation.ts";
import { upload } from "../media/operations/uploads/upload.operation.ts";
import { findUpload } from "../media/operations/uploads/upload-row.ts";
import { typeOfFilename } from "../media/library/names.ts";
import { mediaOf } from "../media/runtime/create-media-core.ts";
import type { UploadInfo } from "../schema/index.ts";
import { withRemoteFile } from "./remote-file.ts";

/** The upload steps a tool calls. The agent's shell sends the bytes between `create` and `complete`. */
export type UploadSteps = {
  /** Starts an upload and returns one URL per part. An agent sends the bytes there without a credential. */
  create(input: Partial<UploadInfo>): ReturnType<typeof createSigned>;
  /**
   * Assembles the file and creates the media document.
   * @throws {HTTPException} 404 for an unknown, finished, expired or foreign upload.
   */
  complete(id: string, parts: unknown): ReturnType<typeof complete>;
  /**
   * Fetches a file under the rules of `withRemoteFile()` and stores it, for an agent that cannot send bytes.
   * The type is `mimeType`, else the one the URL answers with, else the one of the filename.
   * @throws {HTTPException} 400 when the fetch is refused or fails, or no type is known.
   */
  fromUrl(input: {
    url: string;
    filename?: string;
    mimeType?: string;
    folder?: string;
  }): ReturnType<typeof upload>;
};

/**
 * The upload steps of one caller, on the operations of the media module, so the right to upload, the file checks and
 * the hooks stay the same as in the admin.
 * @param origin The origin the agent reaches the site on, for the part URLs.
 */
export function uploadSteps(core: Core, scope: Scope, origin: string): UploadSteps {
  return {
    create: (input) => createSigned(core, scope, input, origin),
    complete: (id, parts) => completeUpload(core, scope, id, parts),
    fromUrl: (input) => uploadFromUrl(core, scope, input),
  };
}

async function completeUpload(core: Core, scope: Scope, id: string, parts: unknown) {
  const row = await findUpload(core, scope, id);
  if (!row)
    throw new HTTPException(404, {
      message: `No upload "${id}". It is finished or older than a day. Call create_upload again.`,
    });
  return complete(core, scope, row, parts);
}

function uploadFromUrl(
  core: Core,
  scope: Scope,
  { url, filename, mimeType, folder }: Parameters<UploadSteps["fromUrl"]>[0],
) {
  return withRemoteFile(url, mediaOf(core).maxSize, (file) => {
    const name = filename || file.filename || "file";
    const type = mimeType ?? file.mimeType ?? typeOfFilename(name);
    if (!type)
      throw new HTTPException(400, {
        message: `The type of "${name}" is unknown. Pass mimeType.`,
      });
    return upload(core, scope, file.data, {
      filename: name,
      mimeType: type,
      folder,
      size: file.size,
    });
  });
}
