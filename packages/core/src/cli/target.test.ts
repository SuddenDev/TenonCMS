import { afterEach, describe, expect, it, vi } from "vitest";
import { join } from "node:path";
import { removeProjects, tempProject } from "../integrations/admin/client-refs/test-project.ts";
import { loadConfig, remoteClient } from "./target.ts";

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await removeProjects();
});

describe("loadConfig", () => {
  it.each([
    ["the global", ""],
    ["the import from nuxt/server", 'import { useRuntimeConfig } from "nuxt/server";'],
  ])("gives a Nuxt config its runtimeConfig through %s", async (_name, line) => {
    vi.stubGlobal("useRuntimeConfig", undefined);
    const root = await tempProject({
      // Outside a Nuxt server, the installed package knows no `runtimeConfig`.
      "node_modules/nuxt/package.json":
        '{ "name": "nuxt", "type": "module", "exports": { "./server": "./server.js" } }',
      "node_modules/nuxt/server.js": "export const useRuntimeConfig = () => ({});",
      "nuxt.config.mjs": 'export default { runtimeConfig: { tenonSecret: "from-nuxt" } };',
      "tenon.config.ts": `${line} export default { secret: useRuntimeConfig().tenonSecret, export() {} };`,
    });
    vi.spyOn(process, "cwd").mockReturnValue(root);

    const cms = await loadConfig(join(root, "tenon.config.ts"));

    expect(cms).toMatchObject({ secret: "from-nuxt" });
  });
});

describe("remoteClient", () => {
  it("sends the key and the instance's Origin to the instance only", async () => {
    const sent: Request[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(new Request(input, init));
      return new Response(null, { status: 204 });
    });
    const { fetchFn } = await remoteClient("https://cms.test/admin", "key-1");

    await fetchFn("https://cms.test/_tenon/import/uploads/u1", { method: "DELETE" });
    await fetchFn("https://bucket.s3.test/a.zip?sig=1", { method: "PUT" });

    expect(sent[0]!.headers.get("origin")).toBe("https://cms.test");
    expect(sent[0]!.headers.get("x-api-key")).toBe("key-1");
    expect(sent[1]!.headers.has("origin")).toBe(false);
    expect(sent[1]!.headers.has("x-api-key")).toBe(false);
  });
});
