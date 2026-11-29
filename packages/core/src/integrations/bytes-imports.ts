import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";

const QUERY = "?bytes";
const PREFIX = "\0tenoncms-bytes:";

/**
 * Serves `import bytes from "./file?bytes"` as a `Uint8Array` with the file inlined in the bundle, so a seed can
 * upload a file on hosts without a file system. Works in Vite and in Nitro's Rollup.
 */
export function bytesImports(): Plugin {
  return {
    name: "tenoncms:bytes-imports",
    enforce: "pre",
    async resolveId(source, importer) {
      if (!source.endsWith(QUERY)) return;
      const file = await this.resolve(source.slice(0, -QUERY.length), importer, {
        skipSelf: true,
      });
      // The query stays at the end, so plugins that load image files by extension, like Astro's, skip the id.
      return file && PREFIX + file.id + QUERY;
    },
    async load(id) {
      if (!id.startsWith(PREFIX)) return;
      const file = id.slice(PREFIX.length, -QUERY.length);
      this.addWatchFile(file);
      const base64 = (await readFile(file)).toString("base64");
      return `export default Uint8Array.from(atob("${base64}"), (char) => char.charCodeAt(0));`;
    },
  };
}
