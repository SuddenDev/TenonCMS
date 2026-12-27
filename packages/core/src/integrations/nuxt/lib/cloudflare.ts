import type {} from "@nuxt/nitro-server/augments";
import type { NuxtHooks } from "@nuxt/schema";
import { JOBS_TASK, withoutJobsTask } from "../../nitro-jobs.ts";
import type { HandlersFolder } from "./handlers-folder.ts";

type NitroOptions = Parameters<NuxtHooks["nitro:init"]>[0]["options"];
/** The part of the Nitro instance that {@link setupCloudflare} changes. */
type Nitro = {
  options: Pick<
    NitroOptions,
    "dev" | "preset" | "alias" | "handlers" | "tasks" | "scheduledTasks" | "entry" | "virtual"
  > &
    // Nitro 3 does not have it.
    Partial<Pick<NitroOptions, "moduleSideEffects">>;
};

/** The CMS behind `/_tenon` and the jobs task: the config, or its local copy in `nuxt dev` on Cloudflare. */
export const SERVER_CMS = "#tenon/server-cms";

const ENTRY = "#tenon/cloudflare-entry";
// Nitro 3's dev server exports from this module what its Worker needs besides the handler.
const DEV_EXPORTS = "#nitro/virtual/dev-worker-exports";

/**
 * Runs the CMS in a Durable Object on Nitro's Cloudflare presets. `/_tenon` and the page cache go to the object, and
 * the Worker entry exports its class as `CmsObject`. Its alarm runs the jobs, so the Nitro task is dropped.
 * The dev server of Nitro 2 cannot run a Durable Object, so there it runs the CMS itself on a SQLite file. The one of
 * Nitro 3 runs the object in workerd.
 * @param runtime Absolute path of the module's `runtime/` folder.
 * @param handlers The folder below it with the handlers.
 * @throws On Cloudflare Pages, which cannot export a Durable Object class.
 */
export function setupCloudflare(nitro: Nitro, runtime: string, handlers: HandlersFolder) {
  const { options } = nitro;
  if (options.dev && handlers === "server") {
    options.alias[SERVER_CMS] = `${runtime}/server/local-cms`;
    return;
  }
  if (options.preset.startsWith("cloudflare-pages"))
    throw new Error(
      "tenoncms: Cloudflare Pages cannot run the CMS object. Use the `cloudflare_module` preset.",
    );

  for (const handler of options.handlers) {
    const folder = `${runtime}/${handlers}`;
    if (handler.handler === `${folder}/handler`) handler.handler = `${folder}/object-handler`;
    if (handler.handler === `${folder}/page-cache`) handler.handler = `${folder}/object-page-cache`;
  }
  delete options.tasks[JOBS_TASK];
  options.scheduledTasks = withoutJobsTask(options.scheduledTasks);

  const object = `export { CmsObject } from ${JSON.stringify(`${runtime}/server/object`)};`;
  if (options.dev) {
    options.virtual[DEV_EXPORTS] = object;
    return;
  }

  // Nitro 2 drops an import without bindings from `node_modules`. `@better-auth/passkey` needs this one at startup.
  options.moduleSideEffects?.push("reflect-metadata");

  // The entry keeps the preset's handler and adds the class.
  const entry = JSON.stringify(options.entry);
  options.virtual[ENTRY] = [
    `export * from ${entry};`,
    `export { default } from ${entry};`,
    object,
  ].join("\n");
  options.entry = ENTRY;
}
