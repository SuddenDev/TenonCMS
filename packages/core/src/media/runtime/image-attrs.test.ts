import { describe, expect, expectTypeOf, it } from "vitest";
import type { ImgHTMLAttributes as ReactImgAttributes } from "react";
import type { ImgHTMLAttributes as VueImgAttributes } from "vue";
import { imageAttrs, pictureAttrs } from "./image-attrs.ts";

const image = { src: "/a.webp", srcset: "/a.webp 320w", width: 320, height: 200, alt: "A" };

describe("imageAttrs", () => {
  it("loads lazily and decodes async unless attrs say otherwise", () => {
    expect(imageAttrs(image)).toMatchObject({ src: "/a.webp", loading: "lazy", decoding: "async" });
    expect(imageAttrs(image, { loading: "eager" })?.loading).toBe("eager");
  });

  it("returns undefined without an image", () => {
    expect(imageAttrs(null)).toBeUndefined();
    expect(pictureAttrs({})).toBeUndefined();
  });

  it("types its result so that it binds to an <img>", () => {
    expectTypeOf(imageAttrs(image)!).toExtend<VueImgAttributes>();
    expectTypeOf(imageAttrs(image)!).toExtend<ReactImgAttributes<HTMLImageElement>>();
    expectTypeOf(pictureAttrs(image)!.img).toExtend<VueImgAttributes>();
  });

  it("types loading and decoding as the values an <img> takes, not as string", () => {
    expectTypeOf<{ loading: string }>().not.toExtend<VueImgAttributes>();
    expectTypeOf<{ decoding: string }>().not.toExtend<VueImgAttributes>();
    expectTypeOf(imageAttrs(image)!.loading).not.toEqualTypeOf<string>();
    expectTypeOf(imageAttrs(image)!.decoding).not.toEqualTypeOf<string>();
  });
});
