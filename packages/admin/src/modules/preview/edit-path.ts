import type { RouteLocationNormalized } from "vue-router";
import { schema } from "@/shared/api";
import { CONTENT, globalPath, documentPath } from "@/shared/options";

/**
 * The form of the document a visual editor route shows, without the page next to it.
 * @returns The content menu when the route shows no document.
 */
export function editPath({
  path,
  params,
}: Pick<RouteLocationNormalized, "path" | "params">): string {
  const name = params.name as string | undefined;
  if (!name) return CONTENT;
  if (!path.startsWith("/presentation/globals/")) return documentPath(name, params.id as string);
  return globalPath(name, schema.value.globals?.[name]);
}
