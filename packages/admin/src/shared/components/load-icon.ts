import { createLucideIcon, type IconNode } from "@lucide/vue";
import type { Component } from "vue";

type IconData = { name: string; size: number; node: IconNode };

// One chunk per icon. Only the data is imported, so a chunk has no imports and the host's bundler adds no preload
// list to each entry. The index re-exports every icon, so it MUST stay out.
const files = import.meta.glob<IconData>(["./*.mjs", "!./index.mjs"], {
  base: "/node_modules/@lucide/vue/dist/esm/icons",
  import: "__iconData",
});
const file = (name: string) => files[`./${name}.mjs`];

/**
 * Loads a Lucide icon by its file name, e.g. `trash`.
 * An unknown name, including an old name of a renamed icon, loads `circle-question-mark`.
 */
export async function loadIcon(name: string): Promise<Component> {
  const load = file(name) ?? file("circle-question-mark")!;
  return createLucideIcon(await load());
}
