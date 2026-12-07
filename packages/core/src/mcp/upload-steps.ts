import { HTTPException } from "hono/http-exception";
import type { Core, Scope } from "../cms/runtime/types.ts";
import { complete } from "../media/operations/uploads/complete.operation.ts";
import { createSigned } from "../media/operations/uploads/create-signed.operation.ts";
import { findUpload } from "../media/operations/uploads/upload-row.ts";
import type { UploadInfo } from "../schema/index.ts";

/** The two upload steps a tool calls. The agent's shell sends the bytes between them. */
export type UploadSteps = {
  /** Starts an upload and returns one URL per part. An agent sends the bytes there without a credential. */
  create(input: Partial<UploadInfo>): ReturnType<typeof createSigned>;
  /**
   * Assembles the file and creates the media document.
   * @throws {HTTPException} 404 for an unknown, finished, expired or foreign upload.
   */
  complete(id: string, parts: unknown): ReturnType<typeof complete>;
};

/**
 * The upload steps of one caller, on the operations of the media module, so the right to upload, the file checks and
 * the hooks stay the same as in the admin.
 * @param origin The origin the agent reaches the site on, for the part URLs.
 */
export function uploadSteps(core: Core, scope: Scope, origin: string): UploadSteps {
  return {
    create: (input) => createSigned(core, scope, input, origin),
    async complete(id, parts) {
      const row = await findUpload(core, scope, id);
      if (!row)
        throw new HTTPException(404, {
          message: `No upload "${id}". It is finished or older than a day. Call create_upload again.`,
        });
      return complete(core, scope, row, parts);
    },
  };
}
