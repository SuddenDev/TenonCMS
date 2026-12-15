import { describe, expect, it } from "vitest";
import { decorate } from "./decorate.ts";
import type { Images } from "./types.ts";

const served = { url: (key: string) => `/_tenon/media/files/${key}` };
const bucket = { url: (key: string) => `https://cdn.example.com/${key}` };

const file = {
  id: "d93b1e06-6dd2-42c4-a4b5-723e3ddd93f0",
  key: "a.pdf",
  mimeType: "application/pdf",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
const image = {
  id: "2b2f3d95-62b0-4045-b120-94fd46b2942d",
  key: "a.jpg",
  mimeType: "image/jpeg",
  size: 1000,
  width: 2000,
  height: 1000,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const images = (getImage: Images["provider"]["getImage"]): Images => ({
  provider: { getImage },
  format: "webp",
  quality: 80,
  sizes: [640, 1280],
  presets: {},
  maxSize: 10_000,
});

const versionOf = (url: string) => new URL(url, "https://example.com").searchParams.get("v");

describe("decorate()", () => {
  it("adds a version to a URL that tenon serves, and a new one after the row changes", () => {
    const first = decorate({ storage: served }, file).url;
    const later = decorate(
      { storage: served },
      { ...file, updatedAt: "2026-01-02T00:00:00.000Z" },
    ).url;

    expect(first.startsWith("/_tenon/media/files/a.pdf?v=")).toBe(true);
    expect(versionOf(first)).toBeTruthy();
    expect(versionOf(later)).not.toBe(versionOf(first));
    expect(decorate({ storage: served }, file).url).toBe(first);
  });

  it("gives another row at the same key and time another version", () => {
    const other = { ...file, id: "2b2f3d95-62b0-4045-b120-94fd46b2942d" };

    expect(versionOf(decorate({ storage: served }, other).url)).not.toBe(
      versionOf(decorate({ storage: served }, file).url),
    );
  });

  it("versions the thumbnail and every variant that tenon serves", () => {
    const plain = decorate({ storage: served }, image);
    const version = versionOf(plain.url);
    expect(version).toBeTruthy();
    expect(versionOf(plain.src)).toBe(version);
    expect(versionOf(plain.thumbnail)).toBe(version);

    const rendered = decorate(
      {
        storage: served,
        images: images(({ key }, m) => ({ url: `/_tenon/media/img/w_${m.width}/${key}` })),
      },
      image,
    );
    const candidates = rendered.srcset.split(", ").map((entry: string) => entry.split(" "));
    expect(versionOf(rendered.src)).toBe(version);
    expect(candidates.length).toBeGreaterThan(0);
    for (const [url, descriptor] of candidates) {
      expect(versionOf(url)).toBe(version);
      expect(descriptor).toMatch(/^\d+[wx]$/);
    }
  });

  it("keeps the version behind the origin of a CMS on another host", () => {
    const { url } = decorate({ storage: served, origin: "https://cms.example.com" }, file);

    expect(url.startsWith("https://cms.example.com/_tenon/media/files/a.pdf?v=")).toBe(true);
  });

  it("leaves URLs that tenon does not serve as they are", () => {
    expect(decorate({ storage: bucket }, file).url).toBe("https://cdn.example.com/a.pdf");

    let original = "";
    const hosted = decorate(
      {
        storage: served,
        images: images((src, m) => {
          original = src.url;
          return { url: `https://img.example.com/${src.key}?w=${m.width}` };
        }),
      },
      image,
    );
    expect(hosted.src.startsWith("https://img.example.com/a.jpg?w=")).toBe(true);
    expect(versionOf(hosted.src)).toBeNull();
    expect(original).toBe("/_tenon/media/files/a.jpg");
  });

  it("adds no version to a row without a readable update time", () => {
    const { updatedAt: _, ...partial } = file;

    expect(decorate({ storage: served }, partial).url).toBe("/_tenon/media/files/a.pdf");
  });
});
