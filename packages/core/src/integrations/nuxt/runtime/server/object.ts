import cms from "#tenon/config";
import { tenonObject } from "tenoncms/cloudflare";

/** The CMS object. The Worker entry exports it, and `wrangler.jsonc` binds it as `CMS`. */
export const CmsObject = tenonObject(cms);
