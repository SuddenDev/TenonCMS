import { getSchema, type Extensions } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import { renderToHTMLString } from "@tiptap/static-renderer/pm/html-string";
import { RICHTEXT_FEATURES, richtextExtensions } from "./extensions.ts";
import { checkRichtextContent } from "./validation.ts";
import type { RichtextDocument } from "../config/types.ts";

/** Content and custom extensions shared by the frontend renderers. */
export type RichtextProps = {
  content?: RichtextDocument | null;
  extensions?: Record<string, Extensions>;
};

type RenderSetup = { custom: Extensions; extensions: Extensions; schema: Schema };

/** One Tiptap setup per list of feature names. A site has few of them, so the map stays small. */
const setups = new Map<string, RenderSetup>();

/**
 * Renders validated Tiptap JSON to HTML in browsers and on the server.
 *
 * The Tiptap setup is built once and reused while the calls pass the same extension instances, in a new object or
 * not. A caller SHOULD create its extensions once, outside the render path.
 */
export function renderRichtext(
  content: RichtextDocument | null | undefined,
  extensions: Record<string, Extensions> = {},
): string {
  if (!content) return "";

  const setup = renderSetup(extensions);
  checkRichtextContent(content, setup.schema);

  // A parsed node, so the renderer does not build the schema again.
  return renderToHTMLString({
    content: setup.schema.nodeFromJSON(content),
    extensions: setup.extensions,
  });
}

function renderSetup(extensions: Record<string, Extensions>): RenderSetup {
  const names = Object.keys(extensions);
  const key = names.join("\n");
  const custom = Object.values(extensions).flat();
  const cached = setups.get(key);
  const reusable =
    cached?.custom.length === custom.length &&
    custom.every((extension, index) => extension === cached.custom[index]);
  if (cached && reusable) return cached;

  const all = richtextExtensions([...RICHTEXT_FEATURES, ...names], extensions, {
    block: true,
    text: true,
  });
  const setup = { custom, extensions: all, schema: getSchema(all) };
  setups.set(key, setup);

  return setup;
}
