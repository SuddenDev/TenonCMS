import { createMainImages } from "../media/runtime/main-image.ts";

export type { LinkRead } from "../links/config/types.ts";
export { linkAttrs } from "../links/runtime/link-attrs.ts";
export { imageAttrs, type PictureSource, pictureAttrs } from "../media/runtime/image-attrs.ts";
export { type BlocksEdit, editBlock } from "../preview/runtime/bind-elements.ts";
export type { Image } from "../schema/inference/data.ts";

/** The main images that Astro's `Blocks` marks for its `Image` and `Picture`. */
export const mainImages = createMainImages();
