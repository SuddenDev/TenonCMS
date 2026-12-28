import type {} from "@nuxt/nitro-server/augments";
import type { NuxtHooks } from "@nuxt/schema";
import type { HandlersFolder } from "./handlers-folder.ts";

type NitroOptions = Parameters<NuxtHooks["nitro:init"]>[0]["options"];
/** The part of the Nitro instance that {@link setupPageCache} changes. */
type Nitro = { options: Pick<NitroOptions, "handlers" | "plugins" | "virtual"> };

const PAGE_CACHE = "#tenon/page-cache";

/**
 * Adds the page cache to the server: the middleware that looks a page up, and on Nitro 2 the plugin that stores a
 * rendered one. On Nitro 3 the middleware stores it too. Both do nothing without `cache` in the config, which only the
 * running server knows. The middleware goes last, so the host's own middleware runs before a stored page is served.
 * @param runtime Absolute path of the module's `runtime/` folder.
 * @param folder The folder below it with the handlers.
 * @param build The id of the build. Pages of another build are never served.
 */
export function setupPageCache(
  nitro: Nitro,
  runtime: string,
  folder: HandlersFolder,
  build: string,
) {
  const { options } = nitro;
  options.virtual[PAGE_CACHE] = `export const build = ${JSON.stringify(build)};`;
  options.handlers.push({ middleware: true, handler: `${runtime}/${folder}/page-cache` });
  if (folder === "server") options.plugins.push(`${runtime}/server/page-cache-store`);
}
