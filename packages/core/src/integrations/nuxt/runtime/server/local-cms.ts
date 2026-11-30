import { mkdirSync } from "node:fs";
import cms from "#tenon/config";
import { withDatabase } from "tenoncms/cloudflare";
import { sqlite } from "tenoncms/sqlite";

// `nuxt dev` cannot run the CMS object. The dev server runs the CMS on a file in Wrangler's local state instead.
const dir = ".wrangler/state/tenon";
mkdirSync(dir, { recursive: true });

/** The CMS of `nuxt dev` on Cloudflare. */
export default withDatabase(cms, sqlite(`${dir}/cms.db`));
