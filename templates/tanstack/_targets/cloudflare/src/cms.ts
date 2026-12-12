import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { cmsObjectStub, createObjectClient } from "tenoncms/cloudflare";
import cms from "../tenon.config";

/**
 * The CMS for the current request: the HTTP client over the CMS object. It sends the request's cookie, so the
 * session's access rules apply, and the preview cookie shows drafts in the admin's preview.
 */
export const cmsForRequest = () => createObjectClient(getRequest(), cmsObjectStub(env.CMS, cms));
