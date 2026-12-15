import type {} from "@nuxt/nitro-server/augments";
import type { NuxtHooks } from "@nuxt/schema";
import { JOBS_TASK, withoutJobsTask } from "../../nitro-jobs.ts";

type NitroOptions = Parameters<NuxtHooks["nitro:init"]>[0]["options"];
/** The part of the Nitro instance that {@link setupCloudflare} changes. */
type Nitro = {
  options: Pick<
    NitroOptions,
    "dev" | "preset" | "alias" | "handlers" | "tasks" | "scheduledTasks" | "entry" | "virtual"
  >;
};

/** The CMS behind `/_tenon` and the jobs task: the config, or its local copy in `nuxt dev` on Cloudflare. */
export const SERVER_CMS = "#tenon/server-cms";

const ENTRY = "#tenon/cloudflare-entry";

/**
 * Runs the CMS in a Durable Object on Nitro's Cloudflare presets. `/_tenon` and the page cache go to the object, and
 * the Worker entry exports its class as `CmsObject`. Its alarm runs the jobs, so the Nitro task is dropped.
 * `nuxt dev` cannot run a Durable Object, so there the dev server runs the CMS itself on a SQLite file.
 * @param server Absolute path of the module's `runtime/server/` folder.
 * @throws On Cloudflare Pages, which cannot export a Durable Object class.
 */
export function setupCloudflare(nitro: Nitro, server: string) {
  const { options } = nitro;
  if (options.dev) {
    options.alias[SERVER_CMS] = `${server}/local-cms`;
    return;
  }
  if (options.preset.startsWith("cloudflare-pages"))
    throw new Error(
      "tenoncms: Cloudflare Pages cannot run the CMS object. Use the `cloudflare_module` preset.",
    );

  for (const handler of options.handlers) {
    if (handler.handler === `${server}/handler`) handler.handler = `${server}/object-handler`;
    if (handler.handler === `${server}/page-cache`) handler.handler = `${server}/object-page-cache`;
  }
  delete options.tasks[JOBS_TASK];
  options.scheduledTasks = withoutJobsTask(options.scheduledTasks);

  // The entry keeps the preset's handler and adds the class. Nitro 3 does the same for `exports.cloudflare.ts`.
  const entry = JSON.stringify(options.entry);
  options.virtual[ENTRY] = [
    `export * from ${entry};`,
    `export { default } from ${entry};`,
    `export { CmsObject } from ${JSON.stringify(`${server}/object`)};`,
  ].join("\n");
  options.entry = ENTRY;
}
