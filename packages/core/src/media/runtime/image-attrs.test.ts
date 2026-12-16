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

  it("loads an image of high priority eagerly, in both spellings of the attribute", () => {
    expect(imageAttrs(image, { fetchpriority: "high" })?.loading).toBe("eager");
    expect(imageAttrs(image, { fetchPriority: "high" })?.loading).toBe("eager");
    expect(imageAttrs(image, { fetchpriority: "low" })?.loading).toBe("lazy");
  });

  it("keeps an explicit loading with high priority", () => {
    const attrs = { fetchpriority: "high", loading: "lazy" };
    expect(imageAttrs(image, attrs)).toMatchObject(attrs);
  });

  describe("for the main image", () => {
    const main = (attrs = {}) => imageAttrs(image, attrs, () => true);

    it("loads eagerly with high priority", () => {
      expect(main()).toMatchObject({ loading: "eager", fetchpriority: "high" });
      expect(main({ loading: "eager" })).toMatchObject({ fetchpriority: "high" });
    });

    it("sets no priority with an explicit lazy loading", () => {
      expect(main({ loading: "lazy" })).not.toHaveProperty("fetchpriority");
    });

    it("keeps an explicit priority in both spellings", () => {
      expect(main({ fetchpriority: "low" })).toMatchObject({
        loading: "lazy",
        fetchpriority: "low",
      });
      expect(main({ fetchPriority: "auto" })).not.toHaveProperty("fetchpriority");
    });

    it("takes a source of a picture as well, because the <img> shows it", () => {
      const mobile = { ...image };
      const picture = pictureAttrs(image, [{ image: mobile }], {}, (img) => img === mobile);
      expect(picture?.img).toMatchObject({ loading: "eager", fetchpriority: "high" });
    });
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
