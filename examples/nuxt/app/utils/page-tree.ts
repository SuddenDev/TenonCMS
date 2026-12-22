export type MenuPage = { id: string; title: string; path: string; children: MenuPage[] };

/** Puts each page inside its parent. A page whose parent is not in `pages` goes to the top. The order stays. */
export function pageTree(
  pages: { id: string; title: string; path?: string | null; parent?: string | null }[],
): MenuPage[] {
  const items = new Map<string, MenuPage>();
  for (const { id, title, path } of pages)
    if (path) items.set(id, { id, title, path, children: [] });

  const top: MenuPage[] = [];
  for (const { id, parent } of pages) {
    const item = items.get(id);
    if (item) (items.get(parent ?? "")?.children ?? top).push(item);
  }
  return top;
}
