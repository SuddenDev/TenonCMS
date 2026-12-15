import { expect, it } from "vitest";
import { removeAdminChunks } from "./remove-admin-chunks.ts";

type Manifest = Parameters<typeof removeAdminChunks>[0];
type Links = Partial<
  Pick<Manifest[string], "isEntry" | "imports" | "dynamicImports" | "css" | "assets">
>;

/** The keys that stay after the admin's chunks are removed. */
function kept(chunks: Record<string, Links>) {
  const manifest: Manifest = Object.fromEntries(
    Object.entries(chunks).map(([key, links]) => [key, { file: key, ...links }]),
  );
  removeAdminChunks(manifest, "admin");
  return Object.keys(manifest).sort();
}

it("removes the admin entry and every chunk, style and asset only it reaches", () => {
  expect(
    kept({
      site: { isEntry: true },
      admin: { isEntry: true, imports: ["mount"], css: ["admin.css"] },
      mount: { dynamicImports: ["view"] },
      view: { imports: ["table"], dynamicImports: ["icon"], assets: ["font.woff2"] },
      table: {},
      icon: {},
      "admin.css": {},
      "font.woff2": {},
    }),
  ).toEqual(["site"]);
});

it("keeps what the site reaches too, by static and dynamic imports", () => {
  expect(
    kept({
      site: { isEntry: true, imports: ["vue"], dynamicImports: ["preview"] },
      preview: { dynamicImports: ["bar"] },
      bar: { css: ["shared.css"], assets: ["shared.woff2"] },
      admin: { isEntry: true, imports: ["vue", "bar", "view"] },
      view: { css: ["shared.css", "view.css"] },
      vue: {},
      "shared.css": {},
      "shared.woff2": {},
      "view.css": {},
    }),
  ).toEqual(["bar", "preview", "shared.css", "shared.woff2", "site", "vue"]);
});

it("keeps the site's entry when an admin chunk imports it", () => {
  expect(
    kept({
      site: { isEntry: true, imports: ["vue"] },
      admin: { isEntry: true, imports: ["field"] },
      field: { imports: ["site"] },
      vue: {},
    }),
  ).toEqual(["site", "vue"]);
});

// Nuxt unlinks pages and global components from the entry, so no entry leads to them.
it("keeps a chunk that neither entry reaches, with its imports", () => {
  expect(
    kept({
      site: { isEntry: true },
      page: { imports: ["shared"], css: ["page.css"] },
      admin: { isEntry: true, imports: ["shared"] },
      shared: {},
      "page.css": {},
    }),
  ).toEqual(["page", "page.css", "shared", "site"]);
});

it("ends on import cycles", () => {
  expect(
    kept({
      site: { isEntry: true, imports: ["a"] },
      a: { imports: ["b"] },
      b: { imports: ["a"] },
      admin: { isEntry: true, imports: ["c"] },
      c: { dynamicImports: ["d"] },
      d: { imports: ["c", "admin"] },
    }),
  ).toEqual(["a", "b", "site"]);
});
