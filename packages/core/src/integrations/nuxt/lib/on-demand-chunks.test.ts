import { readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { build } from "vite";
import { removeProjects, tempProject } from "../../admin/client-refs/test-project.ts";
import { onDemandChunks } from "./on-demand-chunks.ts";

afterEach(removeProjects);

it("unlinks what tenoncms loads on demand and keeps the host's lazy imports", async () => {
  const root = await tempProject({
    "site.js": `import "./tenoncms/preview.js"; import("./chart.js"); import("./tenoncms/richtext.js");`,
    // The admin's entry shares the registry, so the registry's chunk belongs to no single module.
    "tenoncms/admin.js": `import "virtual:registry"; console.log("admin");`,
    "chart.js": "console.log('chart')",
    "tenoncms/preview.js": `import("./bar.js"); import("virtual:registry");`,
    "tenoncms/bar.js": "console.log('bar')",
    "tenoncms/richtext.js": "console.log('richtext')",
  });
  // Vite reports real paths, and macOS's temp folder is a symlink.
  const { plugin, unlink } = onDemandChunks(join(await realpath(root), "tenoncms"));
  const registry = {
    name: "registry",
    resolveId: (id: string) => (id === "virtual:registry" ? "\0registry" : undefined),
    load: (id: string) => (id === "\0registry" ? "console.log('registry')" : undefined),
  };
  await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [registry, plugin],
    build: {
      manifest: "manifest.json",
      rolldownOptions: { input: [join(root, "site.js"), join(root, "tenoncms/admin.js")] },
    },
  });
  const manifest = JSON.parse(await readFile(join(root, "dist/manifest.json"), "utf8"));
  expect(manifest["site.js"].dynamicImports).toHaveLength(4);

  unlink(manifest);

  expect(manifest["site.js"].dynamicImports.sort()).toEqual(["chart.js", "tenoncms/richtext.js"]);
  expect(manifest["tenoncms/bar.js"]).toBeDefined();
});
