import { tenonObject } from "tenoncms/cloudflare";
import cms from "../tenon.config";

// The Worker's entry. wrangler.jsonc binds the CMS object as `CMS`.
export const CmsObject = tenonObject(cms);

export { default } from "@tanstack/react-start/server-entry";
