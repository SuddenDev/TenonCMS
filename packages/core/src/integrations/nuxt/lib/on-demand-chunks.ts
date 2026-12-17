import { basename } from "node:path/posix";
import type { NuxtHooks } from "@nuxt/schema";
import type { Plugin } from "vite";

type Manifest = Parameters<NuxtHooks["build:manifest"]>[0];

/**
 * Keeps the chunks that tenoncms loads on demand out of the prefetch links of the host's pages: the admin bar, the
 * live preview and the client registry. Nuxt prefetches every lazy import of the app's entry, but only a signed-in
 * editor needs these. A lazy import in the host's own code keeps its link.
 * @param dist Absolute path of the `dist/` folder of tenoncms.
 */
export function onDemandChunks(dist: string) {
  const files = new Set<string>();

  const plugin: Plugin = {
    name: "tenoncms:on-demand-chunks",
    generateBundle(_, bundle) {
      const onDemand = (id: string) =>
        this.getModuleInfo(id)?.dynamicImporters.some((by) => by.startsWith(`${dist}/`));
      for (const chunk of Object.values(bundle))
        if (chunk.type === "chunk" && chunk.moduleIds.some(onDemand))
          files.add(basename(chunk.fileName));
    },
  };

  /** Removes the links to these chunks from the manifest. The browser loads them by file name. */
  const unlink = (manifest: Manifest) => {
    const onDemand = (key: string) => files.has(basename(manifest[key]?.file ?? ""));
    for (const chunk of Object.values(manifest))
      chunk.dynamicImports &&= chunk.dynamicImports.filter((key) => !onDemand(key));
  };

  return { plugin, unlink };
}
