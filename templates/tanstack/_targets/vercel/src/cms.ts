import { getRequest } from "@tanstack/react-start/server";
import cms from "../tenon.config";

/**
 * The CMS for the current request. Its session's access rules apply, and the preview cookie shows drafts in the
 * admin's preview.
 */
export const cmsForRequest = () => cms.withSession(getRequest());
