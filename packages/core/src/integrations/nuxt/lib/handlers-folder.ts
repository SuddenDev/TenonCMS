import type { Nuxt } from "@nuxt/schema";

/** The folder below `runtime/` with the handlers for the host's Nitro: h3 v1 in `server`, h3 v2 in `nitro3`. */
export type HandlersFolder = "server" | "nitro3";

/**
 * Picks the handlers for the host's Nitro. Nuxt 5 runs Nitro 3, and so does Nuxt 4.7 with `nitro` installed.
 * `addServerHandler()` can pick a variant itself, but only from Nuxt 4.6.
 */
export function handlersFolder({ options }: Pick<Nuxt, "options">): HandlersFolder {
  // Nuxt sets it from 4.6. An older one runs Nitro 2.
  return (options as { _nitroMajor?: number })._nitroMajor === 3 ? "nitro3" : "server";
}
