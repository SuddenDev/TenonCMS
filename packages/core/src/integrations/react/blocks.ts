import { type ComponentType, createElement, type HTMLAttributes, type ReactNode } from "react";
import { type BlocksEdit, editBlock } from "../../preview/runtime/bind-elements.ts";
import type { BlockProps } from "../../client/types/schema.ts";
import { mainImages } from "./image.ts";
import { type PrimitiveProps, renderPrimitive } from "./primitive.ts";

export type { BlocksEdit } from "../../preview/runtime/bind-elements.ts";
export type { BlockProps } from "../../client/types/schema.ts";

type Block = { id?: string; blockType: string };

export type BlocksProps = PrimitiveProps &
  HTMLAttributes<HTMLElement> & {
    blocks?: readonly Block[] | null;
    components: Record<string, ComponentType<{ block: any; edit: BlockProps["edit"] }>>;
    edit?: BlocksEdit;
    children?: ReactNode;
  };

/**
 * Renders each block with the component of its `blockType`, with the props `block` and `edit`. A type without a
 * component renders nothing. Without the `edit` prop, `edit()` returns `undefined`. The first large image of the
 * first block loads first. Uses no hooks or context, so it also renders in server components.
 * @example
 * <Blocks blocks={page.content} components={{ hero: Hero }} edit={{ collection: "pages", id: page.id, path: "content" }} />
 */
export function Blocks({
  blocks,
  components,
  edit,
  as = "div",
  asChild,
  children,
  ...attrs
}: BlocksProps) {
  mainImages.mark((blocks ?? []).filter((block) => components[block.blockType]));
  const content = (blocks ?? []).map((block, index) => {
    const component = components[block.blockType];
    if (!component) return null;
    const bind = (path?: string) => editBlock(edit, blocks, block, path);
    return createElement(component, { key: block.id ?? index, block, edit: bind });
  });
  return renderPrimitive(as, asChild, attrs, content, children);
}
