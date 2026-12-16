import { isObject } from "../../schema/condition.ts";

type Blocks = readonly unknown[];
type Data = Record<string, unknown>;

/** Whether an image is the main image of its page. */
export type IsMainImage = (image: object | null | undefined) => boolean;

/** The smallest main image in square pixels, as in WordPress. Skips logos and icons. */
const MIN_AREA = 50_000;

/**
 * The image that a page most likely shows first: the first large one in the first block, in field order, also in its
 * groups, lists and nested blocks. Images of related documents do not count.
 * @returns `undefined` when the first block has no large image. Later blocks are not searched.
 */
export function findMainImage(blocks: Blocks): object | undefined {
  for (const value of dataIn(blocks.slice(0, 1), false)) if (isLargeImage(value)) return value;
  return undefined;
}

/**
 * Remembers the main image of rendered blocks, for renderers without a context. `mark()` MUST run before the images
 * of the blocks render. It does nothing for blocks inside blocks it has seen. Each renderer MUST have its own store:
 * the browser does not see what Astro marks on the server, so an island that read it would not hydrate.
 */
export function createMainImages(): { mark(blocks: Blocks): void; isMain: IsMainImage } {
  // ponytail: an object that two pages share in memory keeps its mark on both. Reads return new objects.
  const main = new WeakSet<object>();
  const nested = new WeakSet<object>();

  return {
    mark(blocks) {
      if (blocks.some((block) => isObject(block) && nested.has(block))) return;

      for (const value of dataIn(blocks, true)) {
        main.delete(value);
        if (value.blockType && !blocks.includes(value)) nested.add(value);
      }

      const image = findMainImage(blocks);
      if (image) main.add(image);
    },
    isMain: (image) => !!image && main.has(image),
  };
}

// Every object in `value`, depth first in field order. `related` also walks into the documents of relations.
function* dataIn(value: unknown, related: boolean, inList = false): Generator<Data> {
  if (Array.isArray(value)) {
    for (const item of value) yield* dataIn(item, related, true);
    return;
  }
  if (!isPlain(value) || (!related && isRelated(value, inList))) return;

  yield value;
  for (const child of Object.values(value)) yield* dataIn(child, related);
}

// A block MAY hold what is no data, such as a React element, whose owner leads in circles.
function isPlain(value: unknown): value is Data {
  if (!isObject(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// A related document has metadata. With a `select` it keeps only its `id`, which a group does not have. In a list, it
// then looks like an array item and counts as one.
const isRelated = (value: Data, inList: boolean) =>
  !isImage(value) && ("hasDraft" in value || (!inList && "id" in value));

// Images of rich text have no `mimeType`. `Image` does not render them.
const isImage = (value: Data) =>
  typeof value.src === "string" && typeof value.mimeType === "string";

const isLargeImage = (value: Data) =>
  isImage(value) && Number(value.width) * Number(value.height) >= MIN_AREA;
