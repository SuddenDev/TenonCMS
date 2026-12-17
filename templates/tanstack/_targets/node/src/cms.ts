import { getRequest, setResponseStatus } from "@tanstack/react-start/server";
import cms from "../tenon.config";

/**
 * The CMS for the current request. Its session's access rules apply, and the preview cookie shows drafts in the
 * admin's preview.
 */
export const cmsForRequest = () =>
  cms.withSession(getRequest()).catch((error) => {
    // An API key that is not valid throws a 401. TanStack Start answers 500 unless the status is set here.
    setResponseStatus(error.status);
    throw error;
  });
