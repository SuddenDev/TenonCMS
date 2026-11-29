import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build, runnerImport, type Plugin } from "vite";
import { afterEach, expect, it } from "vitest";
import { removeProjects, tempProject } from "./admin/client-refs/test-project.ts";
import { bytesImports } from "./bytes-imports.ts";

afterEach(removeProjects);

const BYTES = Uint8Array.from({ length: 256 }, (_, i) => i);

async function project() {
  const root = await tempProject({ "entry.ts": `export { default } from "./photo.webp?bytes";` });
  await writeFile(join(root, "photo.webp"), BYTES);
  return root;
}

it("imports a file as bytes in Vite's module runner, as the CLI loads the config", async () => {
  const root = await project();
  const { module } = await runnerImport<{ default: Uint8Array }>(join(root, "entry.ts"), {
    configFile: false,
    logLevel: "error",
    plugins: [bytesImports()],
  });
  expect(module.default).toEqual(BYTES);
});

it("inlines the bytes in a server build, past plugins that load image files", async () => {
  const root = await project();
  // Astro's asset plugin loads every id that ends in an image extension.
  const images: Plugin = {
    name: "images",
    enforce: "pre",
    load: (id) => (id.endsWith(".webp") ? `export default "image"` : undefined),
  };
  const result = await build({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [images, bytesImports()],
    build: { write: false, ssr: join(root, "entry.ts") },
  });
  const [output] = Array.isArray(result) ? result : [result];
  const code = "output" in output ? output.output[0].code : "";
  const { default: bytes } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
  expect(bytes).toEqual(BYTES);
});
