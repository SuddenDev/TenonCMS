import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseAst } from "vite";
import { expect, it } from "vitest";

const runtime = fileURLToPath(new URL("./runtime/", import.meta.url));
const files = async (folder: string) =>
  (await readdir(runtime + folder)).map((file) => `${folder}/${file}`);
const nitro3 = await files("nitro3");

// Nitro 2 does not transpile files under `node_modules`, so an installed tenoncms ships these to Rollup as they are.
it.each([...(await files("server")), ...nitro3])(
  "keeps runtime/%s free of TypeScript syntax",
  async (file) => {
    const code = await readFile(runtime + file, "utf8");
    expect(() => parseAst(code)).not.toThrow();
  },
);

// Nuxt runs a module that imports these through its Nitro 2 compatibility layer and warns about it.
it.each(nitro3)("keeps runtime/%s free of h3 v1 and Nitro 2 imports", async (file) => {
  const code = await readFile(runtime + file, "utf8");
  expect(code).not.toMatch(/from "(h3|nitropack.*|#imports)"/);
});
