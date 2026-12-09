import { describe, expect, it } from "vitest";
import { allowlist } from "./allowlist.ts";
import { modifierId } from "./modifiers.ts";
import type { Images } from "./types.ts";
import { variantsFor } from "./variants-for.ts";

const images: Images = {
  provider: { getImage: () => ({ url: "" }) },
  format: "webp",
  quality: 80,
  sizes: [320, 640, 1024],
  presets: {
    avatar: { width: 128, height: 128, fit: "cover" },
    og: { width: 1200, height: 630, fit: "cover", format: "jpeg", quality: 85 },
  },
  maxSize: 50 * 1024 ** 2,
};

describe("variantsFor", () => {
  it("uses the field's sizes, else the global ones", () => {
    const widths = (field?: object) =>
      variantsFor(images, field, 5000).srcset.map((v) => v.descriptor);
    expect(widths()).toEqual(["320w", "640w", "1024w"]);
    expect(widths({ sizes: [800, 1600] })).toEqual(["800w", "1600w"]);
  });

  it("ends with the original's width when a size is too wide, and makes it src", () => {
    const v = variantsFor({ ...images, sizes: [320, 640, 1024, 1536, 1920] }, undefined, 1000);
    expect(v.srcset.map((x) => x.descriptor)).toEqual(["320w", "640w", "1000w"]);
    expect(v.src).toEqual({ format: "webp", quality: 80 });
  });

  it("offers the original's width once when a size equals it", () => {
    const v = variantsFor(images, undefined, 640);
    expect(v.srcset.map((x) => x.descriptor)).toEqual(["320w", "640w"]);
  });

  it("offers only the original's width when every size is too wide", () => {
    const v = variantsFor(images, undefined, 100);
    expect(v.srcset.map((x) => x.descriptor)).toEqual(["100w"]);
    expect(v.src).toEqual({ format: "webp", quality: 80 });
  });

  it("adds no entry when every size fits", () => {
    const v = variantsFor(images, undefined, 5000);
    expect(v.srcset.map((x) => x.descriptor)).toEqual(["320w", "640w", "1024w"]);
    expect(v.src).toEqual({ format: "webp", quality: 80, width: 1024 });
  });

  it("uses only modifiers of the allowlist for an image of any width", () => {
    const fields = [undefined, { sizes: [800, 1600] }, { preset: "og", sizes: [600, 2400] }];
    const allowed = allowlist(images, fields);
    for (const field of fields)
      for (const width of [100, 640, 1000, 3000]) {
        const { src, srcset } = variantsFor(images, field, width);
        for (const modifiers of [src, ...srcset.map((v) => v.modifiers)])
          expect(allowed.has(modifierId(modifiers)), `${modifierId(modifiers)} at ${width}`).toBe(
            true,
          );
      }
  });

  it("keeps the sizes that fit when the modifiers set a size of their own", () => {
    const v = variantsFor(images, { preset: "og", sizes: [600, 2400] }, 1000);
    expect(v.srcset.map((x) => x.descriptor)).toEqual(["600w"]);
  });

  it("gives 1x and 2x for a fixed width without field sizes", () => {
    const v = variantsFor(images, { preset: "avatar" }, 1000);
    expect(v.srcset.map((x) => [x.descriptor, x.modifiers.width, x.modifiers.height])).toEqual([
      ["1x", 128, 128],
      ["2x", 256, 256],
    ]);
    expect(v.src.width).toBe(128);
    expect(variantsFor(images, { preset: "avatar" }, 200).srcset).toHaveLength(1);
  });
});
