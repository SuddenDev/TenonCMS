import type { ImageOptions, Modifiers } from "../../schema/fields/image.ts";
import { API_BASE } from "../../client/constants.ts";
import type { Images } from "./types.ts";
import { thumbnailUrl } from "../variants/thumbnail.ts";
import { variantsFor } from "./variants-for.ts";

/**
 * A media document with its computed URLs: `url` for every file, and `src` / `srcset` for images, built from `field`'s options.
 * Without a provider, for SVG and for images above `images.maxSize`, `src` is the original and `srcset` is empty. Without a
 * provider, raster images also get `thumbnail`, the admin's small preview. With `media.origin`, each URL that is a path
 * starts with it; the provider still gets the original's stored URL.
 *
 * A URL that core serves ends with `?v=` and {@link mediaVersion}, so a browser or CDN that holds a copy asks again
 * after the row changes. The routes ignore the parameter.
 */
export function decorate(
  media: { storage: { url(key: string): string }; images?: Images; origin?: string },
  doc: Record<string, any>,
  field?: ImageOptions,
): Record<string, any> {
  const on = (path: string) => onOrigin(media.origin, versioned(path, doc));
  const stored = media.storage.url(doc.key);
  const url = on(stored);
  if (!isImage(doc)) return { ...doc, url };

  const { images } = media;
  if (!images) {
    const thumbnail = isRaster(doc) ? { thumbnail: on(thumbnailUrl(doc.key)) } : {};
    return { ...doc, url, src: url, srcset: "", ...thumbnail };
  }
  if (!hasVariants(images, doc)) return { ...doc, url, src: url, srcset: "" };

  const { src, srcset } = variantsFor(images, field, doc.width);
  const original = { key: doc.key, url: stored, width: doc.width, height: doc.height };
  const urlOf = (modifiers: Modifiers) => on(images.provider.getImage(original, modifiers).url);
  return {
    ...doc,
    url,
    src: urlOf(src),
    srcset: srcset.map((v) => `${urlOf(v.modifiers)} ${v.descriptor}`).join(", "),
  };
}

/** Whether an image gets variants: a raster image, at most `images.maxSize`. */
export const hasVariants = (images: Images, doc: Record<string, any>) =>
  isRaster(doc) && doc.size <= images.maxSize;

/** Whether a file is a raster image with dimensions: not an SVG, and with a readable header. */
export const isRaster = (doc: Record<string, any>) =>
  isImage(doc) && doc.mimeType !== "image/svg+xml" && Boolean(doc.width);

/**
 * The version of a media row, as a short string: its last write and the start of its id. Another file at the same key
 * is another row, so it has another version, also when both are written in the same millisecond.
 * @returns `undefined` for a row without a readable `updatedAt`, such as a partial one.
 */
export function mediaVersion(doc: Record<string, any>): string | undefined {
  const time = new Date(doc.updatedAt).getTime();
  if (Number.isNaN(time)) return undefined;
  return time.toString(36) + String(doc.id ?? "").slice(0, 4);
}

// Only a URL that core serves gets the version: a bucket or an image service decides on its own cache.
function versioned(url: string, doc: Record<string, any>) {
  const version = mediaVersion(doc);
  if (!version || !url.startsWith(`${API_BASE}/media/`)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}v=${version}`;
}

// A URL with a scheme or a host stays as it is.
function onOrigin(origin: string | undefined, url: string) {
  return origin && url.startsWith("/") && !url.startsWith("//") ? origin + url : url;
}

function isImage(doc: Record<string, any>) {
  return String(doc.mimeType).startsWith("image/");
}
