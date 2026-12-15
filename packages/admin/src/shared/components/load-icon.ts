import { createLucideIcon } from "@lucide/vue";
import type { Component } from "vue";
import { groups, type IconData } from "virtual:tenon-icons";

/**
 * Loads a Lucide icon by its file name, e.g. `trash`.
 * An unknown name, including an old name of a renamed icon, loads `circle-question-mark`.
 */
export async function loadIcon(name: string): Promise<Component> {
  return createLucideIcon(await loadIconData(name));
}

/** The data of the icon that {@link loadIcon} shows. */
export async function loadIconData(name: string): Promise<IconData> {
  const { default: admin } = await groups.admin!();
  const icon = admin.get(name) ?? (await groups[name.charAt(0)]?.())?.default.get(name);
  return icon ?? admin.get("circle-question-mark")!;
}
