import { Hono } from "hono";
import type { Core } from "../../cms/runtime/types.ts";
import { notFound } from "../../http/errors.ts";
import type { Env } from "../../http/middleware/types.ts";
import { isSignedPart } from "../operations/uploads/part-signature.ts";
import { putPart } from "../operations/uploads/put-part.operation.ts";
import { findSignedUpload } from "../operations/uploads/upload-row.ts";

/**
 * `PUT /uploads/:id/parts/:n?exp=&sig=`: one part of an agent's upload, authorized by the signature alone. It MUST
 * mount before the CSRF check and the caller lookup: no cookie or other credential counts, and `curl -T` passes
 * without a content type or an `Origin`. A request without `sig` passes on to the session route. `putPart()` still
 * checks the part's length.
 */
export function signedPartEndpoint(core: Core) {
  return new Hono<Env>().put("/uploads/:id/parts/:n", async (c, next) => {
    const sig = c.req.query("sig");
    if (sig === undefined) return next();

    const id = c.req.param("id");
    const n = Number(c.req.param("n"));
    if (!(await isSignedPart(core.secret, id, n, c.req.query("exp"), sig)))
      return c.json({ message: "Forbidden" }, 403);

    const row = await findSignedUpload(core, id);
    if (!row) throw notFound();

    const data = c.req.raw.body ?? new Blob([]).stream();
    return c.json(await putPart(core, row, n, data));
  });
}
