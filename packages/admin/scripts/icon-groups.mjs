import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const dir = join(dirname(require.resolve("@lucide/vue/package.json")), "dist/esm/icons");

/** File names of the installed Lucide icons, without extension. */
export const iconNames = readdirSync(dir)
  .filter((f) => f.endsWith(".mjs") && f !== "index.mjs")
  .map((f) => f.slice(0, -4))
  .sort();

const ID = "virtual:tenon-icons";
const RESOLVED = `\0${ID}`;

/**
 * Vite plugin for `virtual:tenon-icons`: the Lucide icons as data, in one chunk with the icons the admin uses (`admin`)
 * and one per first letter with the others.
 * Hosts list every client file in their server bundle, so a chunk per icon would slow the start of each site.
 * @param {string} src Folder of the admin's source.
 * @returns {import("vite").Plugin}
 */
export function iconGroups(src) {
  let groups;

  return {
    name: "tenon:icon-groups",
    resolveId: (id) => (id === ID || id.startsWith(`${ID}/`) ? `\0${id}` : undefined),
    async load(id) {
      if (!id.startsWith(RESOLVED)) return;
      groups ??= groupIcons(src);

      if (id === RESOLVED) {
        const loaders = Object.keys(groups).map((g) => `"${g}": () => import("${ID}/${g}")`);
        return `export const groups = { ${loaders.join(", ")} };`;
      }
      const names = groups[id.slice(RESOLVED.length + 1)];
      return `export default new Map(${JSON.stringify(await Promise.all(names.map(readIcon)))});`;
    },
  };
}

/** @returns {Record<string, string[]>} Icon names by group. */
function groupIcons(src) {
  const used = usedNames(src);
  return Object.groupBy(iconNames, (name) => (used.has(name) ? "admin" : name[0]));
}

/**
 * Every quoted word in the source. Some are no icons, such as `"text"`, which only puts an icon more into the group. An
 * icon it misses still loads, from the group of its letter.
 */
function usedNames(src) {
  const files = readdirSync(src, { recursive: true }).filter((f) =>
    /(?<!\.test)\.(vue|ts)$/.test(f),
  );
  const code = files.map((f) => readFileSync(join(src, f), "utf8")).join("\n");
  return new Set(Array.from(code.matchAll(/["'`]([a-z0-9-]+)["'`]/g), ([, word]) => word));
}

async function readIcon(name) {
  const { __iconData } = await import(pathToFileURL(join(dir, `${name}.mjs`)).href);
  return [name, __iconData];
}
