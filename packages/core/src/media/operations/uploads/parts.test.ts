import { describe, expect, it } from "vitest";
import { ValidationError } from "../../../errors.ts";
import { effectivePartSize, requireUploadParts } from "./parts.ts";

describe("effectivePartSize", () => {
  it("keeps the part size while there are at most 10000 parts", () => {
    expect(effectivePartSize(1000, 100)).toBe(100);
    expect(effectivePartSize(1_000_000, 100)).toBe(100);
  });

  it("raises it above 10000 parts", () => {
    expect(effectivePartSize(1_000_001, 100)).toBe(101);
    expect(Math.ceil((5 * 1024 ** 3) / effectivePartSize(5 * 1024 ** 3, 1024))).toBeLessThanOrEqual(
      10_000,
    );
  });
});

describe("requireUploadParts", () => {
  const row = { size: 2500, part_size: 1024 };
  const all = [1, 2, 3].map((n) => ({ n, etag: `e${n}` }));

  it("takes an empty list for a storage that keeps its parts", () => {
    expect(requireUploadParts(row, [], false)).toEqual([]);
  });

  it("takes every part once for a storage that needs the ETags", () => {
    expect(requireUploadParts(row, all, true)).toEqual(all);
  });

  it("refuses a missing or doubled part for a storage that needs the ETags", () => {
    for (const parts of [[], all.slice(0, 2), [all[0], all[0], all[1]]])
      expect(() => requireUploadParts(row, parts, true)).toThrow(ValidationError);
  });
});
