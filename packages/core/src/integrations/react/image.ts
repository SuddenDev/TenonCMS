import { createElement, type ImgHTMLAttributes, version } from "react";
import { imageAttrs } from "../../media/runtime/image-attrs.ts";
import { createMainImages } from "../../media/runtime/main-image.ts";
import type { Image as ImageRead } from "../../schema/inference/data.ts";

export type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet"> & {
  image?: Partial<ImageRead> | null;
  [data: `data-${string}`]: unknown;
};

/** The main images that `Blocks` marks for `Image` and `Picture`. A store, because server components have no context. */
export const mainImages = createMainImages();

// React 18 warns about `fetchPriority`, React 19 about `fetchpriority`.
const priorityProp = Number.parseInt(version) < 19 ? "fetchpriority" : "fetchPriority";

/** The attributes of `imageAttrs()` as React props of an `<img>`. */
export function toImgProps({
  srcset,
  fetchpriority,
  ...rest
}: NonNullable<ReturnType<typeof imageAttrs>>) {
  return { ...rest, srcSet: srcset, ...(fetchpriority && { [priorityProp]: fetchpriority }) };
}

/**
 * Renders a populated `image` field as an `<img>` with its `srcset`, dimensions and `alt`. Loads lazily unless
 * `loading` says otherwise. Pass `sizes` for the width it renders at. Renders nothing without an image.
 * @example
 * <Image image={post.hero} sizes="(min-width: 720px) 720px, 100vw" />
 */
export function Image({ image, ...attrs }: ImageProps) {
  const own = imageAttrs(image, attrs, mainImages.isMain);
  return own ? createElement("img", toImgProps(own)) : null;
}
