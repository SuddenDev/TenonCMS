import cms from "#tenon/config";
import { nitroPageCache } from "tenoncms/page-cache";

/** The Nitro plugin that stores each rendered page that the page cache middleware gave a key. */
export default nitroPageCache(cms);
