import type { Core, Scope } from "../../../cms/runtime/types.ts";
import type { LocalApi } from "../../../cms/api/local-api.ts";
import { requireKnownTarget } from "../../../content/targets.ts";
import { count } from "../count.operation.ts";
import { withLocale } from "../../../content/locale.ts";

export const countLocal =
  (core: Core, scope: Scope): LocalApi["count"] =>
  async (collection, options = {}) => {
    requireKnownTarget(core, "collection", collection);
    return count(core, withLocale(core, scope, options), collection, options);
  };
