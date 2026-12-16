import type { RichtextRenderer } from "./renderer.ts";

/**
 * The renderer in a browser. It loads on demand, because it brings Tiptap along (about 130 KB compressed) and a page
 * from the server already holds its HTML. This file MUST NOT import `render.ts` statically.
 */
export const richtextRenderer: RichtextRenderer = {
  async load() {
    const { renderRichtext } = await import("./render.ts");
    return (richtextRenderer.current = renderRichtext);
  },
};
