import type { Core, Scope } from "../../../cms/runtime/types.ts";
import type { LocalApi } from "../../../cms/api/local-api.ts";
import { ValidationError } from "../../../errors.ts";
import { requireKnownTarget } from "../../../content/targets.ts";
import { withLocale } from "../../../content/locale.ts";
import { countNested } from "../count-nested.operation.ts";

export const countNestedLocal =
  (core: Core, scope: Scope): LocalApi["countNested"] =>
  async (collection, ids, options = {}) => {
    requireKnownTarget(core, "collection", collection);
    if (!core.schema.collections[collection].nested)
      throw new ValidationError({ "": `Collection "${collection}" is not nested` });
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string"))
      throw new ValidationError({ ids: "Invalid ids" });
    return countNested(core, withLocale(core, scope, options), collection, ids, options);
  };
