import type { Core, Scope } from "../../../cms/runtime/types.ts";
import type { UploadInfo } from "../../../schema/index.ts";
import { create } from "./create.operation.ts";
import { signPart } from "./part-signature.ts";
import { DAY } from "./upload-row.ts";

/**
 * Step 1 for an agent: `create()`, with part URLs that need no credential. A part URL of proxied storage becomes
 * absolute and signed, so the agent's shell sends the bytes without a session. A presigned URL of direct storage
 * stays as it is. A signed URL lasts as long as the upload, one day.
 * @param origin The origin the agent reaches the site on.
 * @throws {ForbiddenError} When `media.access.create` denies, before any byte is stored.
 */
export async function createSigned(
  core: Core,
  scope: Scope,
  input: Partial<UploadInfo>,
  origin: string,
) {
  const upload = await create(core, scope, input);
  const exp = Date.now() + DAY;
  const signed = async (n: number, url: string) =>
    url.startsWith("/") ? `${origin}${url}?${await signPart(core.secret, upload.id, n, exp)}` : url;

  const parts = await Promise.all(
    upload.parts.map(async ({ n, url }) => ({ n, url: await signed(n, url) })),
  );
  return { ...upload, parts };
}
