import { describe, expect, it } from "vitest";
import { createMainImages, findMainImage } from "./main-image.ts";

const image = (width = 1600, height = 900) => ({
  id: "m1",
  hasDraft: false,
  mimeType: "image/webp",
  src: "/a.webp",
  srcset: "",
  width,
  height,
});

describe("findMainImage", () => {
  it("takes the first large image of the first block, in field order", () => {
    const [first, second] = [image(), image()];
    const block = { blockType: "hero", logo: image(200, 80), first, second };
    expect(findMainImage([block, { blockType: "image", image: image() }])).toBe(first);
  });

  it("finds nothing when the first block has no large image", () => {
    const text = { id: "b1", blockType: "text", title: "Hi", logo: image(200, 80), cover: null };
    expect(findMainImage([text, { blockType: "image", image: image() }])).toBeUndefined();
    expect(findMainImage([])).toBeUndefined();
  });

  it("looks into groups, arrays, lists of images and nested blocks", () => {
    const own = image();
    expect(findMainImage([{ media: { image: own } }])).toBe(own);
    expect(findMainImage([{ slides: [{ id: "s1", image: own }] }])).toBe(own);
    expect(findMainImage([{ gallery: [own, image()] }])).toBe(own);
    expect(
      findMainImage([
        { blocks: [{ blockType: "text" }, { id: "b2", blockType: "image", image: own }] },
      ]),
    ).toBe(own);
  });

  it("skips the images of related documents", () => {
    const own = image();
    const post = { id: "p1", hasDraft: false, cover: image() };
    expect(findMainImage([{ posts: [post], post, image: own }])).toBe(own);
    // A relation with a `select` has no metadata besides the id.
    expect(findMainImage([{ post: { id: "p1", cover: image() }, image: own }])).toBe(own);
  });

  it("skips values that only look like an image", () => {
    const own = image();
    const { src, srcset, width, height } = own;
    const body = {
      type: "doc",
      content: [{ type: "image", attrs: { src, srcset, width, height } }],
    };
    const video = { src: "https://video.example", width: 1920, height: 1080 };
    expect(findMainImage([{ body, video, image: own }])).toBe(own);
  });

  it("does not walk into objects that are no data, such as a component in a block", () => {
    class Node {
      self = this;
    }
    expect(findMainImage([{ icon: { owner: new Node() } }])).toBeUndefined();
  });
});

describe("createMainImages", () => {
  it("moves the mark when the order of the blocks changes", () => {
    const { mark, isMain } = createMainImages();
    const a = { blockType: "image", image: image() };
    const b = { blockType: "image", image: image() };
    mark([a, b]);
    expect([isMain(a.image), isMain(b.image)]).toEqual([true, false]);
    mark([b, a]);
    expect([isMain(a.image), isMain(b.image)]).toEqual([false, true]);
  });

  it("marks nothing for blocks inside marked blocks, also in a related document", () => {
    const { mark, isMain } = createMainImages();
    const nested = { blockType: "image", image: image() };
    const related = { blockType: "image", image: image() };
    mark([
      { blockType: "text" },
      { blockType: "section", blocks: [nested] },
      { blockType: "shared", section: { id: "s1", hasDraft: false, blocks: [related] } },
    ]);
    mark([nested]);
    mark([related]);
    expect([isMain(nested.image), isMain(related.image)]).toEqual([false, false]);
  });

  it("keeps the marks of two stores apart", () => {
    const image1 = image();
    createMainImages().mark([{ image: image1 }]);
    expect(createMainImages().isMain(image1)).toBe(false);
  });
});
