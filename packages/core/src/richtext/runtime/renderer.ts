import { renderRichtext } from "./render.ts";

/** How the Vue and React components reach `renderRichtext()`, through the package import `#tenon/richtext-renderer`. */
export type RichtextRenderer = {
  /** `undefined` in a browser until `load()` is done. */
  current?: typeof renderRichtext;
  load(): Promise<typeof renderRichtext>;
};

/** The renderer on a server, which renders at once. Browsers get `renderer.browser.ts`. */
export const richtextRenderer: RichtextRenderer = {
  current: renderRichtext,
  load: async () => renderRichtext,
};
