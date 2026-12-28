import { describe, expect, it } from "vitest";
import { JOBS_TASK } from "../../nitro-jobs.ts";
import { SERVER_CMS, setupCloudflare } from "./cloudflare.ts";

const runtime = "/tenoncms/nuxt/runtime";
const server = `${runtime}/server`;

type Preset = Parameters<typeof setupCloudflare>[0]["options"]["preset"];

function nitro(preset: Preset, dev = false) {
  return {
    options: {
      dev,
      preset,
      alias: { [SERVER_CMS]: "/site/tenon.config.ts" },
      handlers: [
        { route: "/_tenon/**", handler: `${server}/handler` },
        { route: "/api/hello", handler: "/site/server/api/hello.ts" },
      ],
      tasks: {
        [JOBS_TASK]: { handler: `${server}/jobs-task`, description: "Runs the due jobs" },
        other: { handler: "/site/task.ts", description: "Another task" },
      },
      scheduledTasks: { "* * * * *": [JOBS_TASK, "other"] },
      entry: "/nitropack/presets/cloudflare/runtime/cloudflare-module",
      virtual: {} as Record<string, string>,
      moduleSideEffects: ["unenv/polyfill/"],
    },
  };
}

describe("setupCloudflare", () => {
  it("sends /_tenon to the object, exports its class and leaves the jobs to its alarm", () => {
    const { options } = nitro("cloudflare-module");
    setupCloudflare({ options }, runtime, "server");

    expect(options.handlers.map((h) => h.handler)).toEqual([
      `${server}/object-handler`,
      "/site/server/api/hello.ts",
    ]);
    expect(Object.keys(options.tasks)).toEqual(["other"]);
    expect(options.scheduledTasks).toEqual({ "* * * * *": ["other"] });
    const entry = options.virtual[options.entry]!;
    expect(entry).toContain(
      'export { default } from "/nitropack/presets/cloudflare/runtime/cloudflare-module";',
    );
    expect(entry).toContain(`export { CmsObject } from "${server}/object";`);
    expect(options.alias[SERVER_CMS]).toBe("/site/tenon.config.ts");
  });

  it("keeps the import of reflect-metadata, which passkeys need, next to the preset's own", () => {
    const { options } = nitro("cloudflare-module");
    setupCloudflare({ options }, runtime, "server");

    expect(options.moduleSideEffects).toContain("reflect-metadata");
    expect(options.moduleSideEffects).toContain("unenv/polyfill/");
  });

  it("runs the CMS on a local file in nuxt dev and keeps the rest", () => {
    const { options } = nitro("cloudflare-dev", true);
    setupCloudflare({ options }, runtime, "server");

    expect(options.alias[SERVER_CMS]).toBe(`${server}/local-cms`);
    expect(options.handlers[0]!.handler).toBe(`${server}/handler`);
    expect(options.tasks).toHaveProperty(JOBS_TASK);
    expect(options.virtual).toEqual({});
  });

  it("sends the page cache to the object too", () => {
    const { options } = nitro("cloudflare-module");
    options.handlers.push({ middleware: true, handler: `${server}/page-cache` } as never);
    setupCloudflare({ options }, runtime, "server");

    expect(options.handlers.at(-1)!.handler).toBe(`${server}/object-page-cache`);
  });

  it("uses the handlers of Nitro 3, and runs the object in its dev server", () => {
    const { options } = nitro("cloudflare-dev", true);
    options.handlers[0]!.handler = `${runtime}/nitro3/handler`;
    setupCloudflare({ options }, runtime, "nitro3");

    expect(options.handlers[0]!.handler).toBe(`${runtime}/nitro3/object-handler`);
    expect(options.tasks).not.toHaveProperty(JOBS_TASK);
    expect(Object.values(options.virtual)).toEqual([
      `export { CmsObject } from "${server}/object";`,
    ]);
    expect(options.alias[SERVER_CMS]).toBe("/site/tenon.config.ts");
  });

  it("refuses Cloudflare Pages, which cannot export the object", () => {
    const { options } = nitro("cloudflare-pages");
    expect(() => setupCloudflare({ options }, runtime, "server")).toThrow(/cloudflare_module/);
  });
});
