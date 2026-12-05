import type { Core, Scope } from "../../../cms/runtime/types.ts";
import type { LocalApi } from "../../../cms/api/local-api.ts";
import { ValidationError } from "../../../errors.ts";
import { withLocale } from "../../../content/locale.ts";
import { type Placement, reorder } from "../reorder.operation.ts";
import { requireWritableCollection } from "./check-writable.ts";

export const reorderLocal =
  (core: Core, scope: Scope): LocalApi["reorder"] =>
  async (collection, id, placement, options = {}) => {
    requireWritableCollection(core, collection);
    if (!core.schema.collections[collection].orderable)
      throw new ValidationError({ "": `Collection "${collection}" is not orderable` });

    return reorder(
      core,
      withLocale(core, scope, options),
      collection,
      id,
      requirePlacement(placement),
      options.sort,
    );
  };

/**
 * Checks a placement from a caller: exactly one of `before` and `after`, with a document id.
 * @throws {ValidationError} For anything else.
 */
function requirePlacement(placement: unknown): Placement {
  if (typeof placement === "object" && placement !== null) {
    const { before, after } = placement as Record<string, unknown>;
    if (typeof before === "string" && after === undefined) return { before };
    if (typeof after === "string" && before === undefined) return { after };
  }
  throw new ValidationError({ placement: "Pass either `before` or `after` with a document id" });
}
