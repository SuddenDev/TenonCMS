import { Hono } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import type { Env } from "../../http/middleware/types.ts";
import { mediaOf } from "../runtime/create-media-core.ts";
import { foldersReadEndpoints, foldersWriteEndpoints } from "./folders.endpoint.ts";
import { filesEndpoints } from "./files.endpoint.ts";
import { imagesEndpoints } from "./images.endpoint.ts";
import { uploadsEndpoints } from "./uploads.endpoint.ts";
import { signedPartEndpoint } from "./signed-part.endpoint.ts";
import { updateEndpoints } from "./update.endpoint.ts";
import { regenerateEndpoints } from "./regenerate.endpoint.ts";
import { deleteEndpoints } from "./delete.endpoint.ts";
import { downloadEndpoint } from "./download.endpoint.ts";
import { thumbnailFileEndpoints, thumbnailWriteEndpoints } from "./thumbnail.endpoint.ts";

/**
 * The media routes in four groups. `files` (`/files`, `/img`, `/thumbnail`) mount before the caller lookup and check
 * `media.access.read` per file. `signed` mounts there too: the part route of an agent's upload, which checks the
 * signature of its URL. `reads` and `writes` mount behind the lookup, like the other content routes.
 * @returns The groups, and `thumbnails` for `/schema`: whether the admin makes its own previews because `media.images`
 * is off.
 */
export function mediaRoutes(core: Core) {
  const files = new Hono<Env>();
  files.route("/", filesEndpoints(core));
  files.route("/", imagesEndpoints(core));
  files.route("/", thumbnailFileEndpoints(core));

  const signed = signedPartEndpoint(core);
  const reads = foldersReadEndpoints(core);

  const writes = new Hono<Env>();
  writes.route("/", downloadEndpoint(core));
  writes.route("/", uploadsEndpoints(core));
  writes.route("/", foldersWriteEndpoints(core));
  writes.route("/", updateEndpoints(core));
  writes.route("/", regenerateEndpoints(core));
  writes.route("/", thumbnailWriteEndpoints(core));
  writes.route("/", deleteEndpoints(core));

  return { files, signed, reads, writes, thumbnails: !mediaOf(core).images };
}
