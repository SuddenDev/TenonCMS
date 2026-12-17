import type { Core, Scope } from "../../../cms/runtime/types.ts";
import type { LocalApi } from "../../../cms/api/local-api.ts";
import { getStoredTranslations } from "../get-stored.operation.ts";

export const getStoredTranslationsLocal =
  (core: Core, scope: Scope): LocalApi["getStoredTranslations"] =>
  async () => {
    if (!core.translations) throw new Error("tenoncms: localization.translations is not set");
    return getStoredTranslations(core, scope, core.translations);
  };
