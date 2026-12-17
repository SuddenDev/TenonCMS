import type { Core, Scope } from "../../../cms/runtime/types.ts";
import type { LocalApi } from "../../../cms/api/local-api.ts";
import { requireKnownTarget } from "../../../content/targets.ts";
import { publishGlobal, publishGlobalLocales } from "../publish.operation.ts";
import { withLocale } from "../../../content/locale.ts";
import { ValidationError } from "../../../errors.ts";

export const publishGlobalLocal =
  (core: Core, scope: Scope): LocalApi["publishGlobal"] =>
  async (name, options = {}) => {
    requireKnownTarget(core, "global", name);
    if (!options.all)
      return (await publishGlobal(
        core,
        withLocale(core, scope, options),
        name,
        options.updatedAt,
      ))!;

    if (options.locale !== undefined || options.updatedAt !== undefined)
      throw new ValidationError({ "": "all MUST NOT be combined with locale or updatedAt" });
    return (await publishGlobalLocales(core, withLocale(core, scope, {}), name))!;
  };
