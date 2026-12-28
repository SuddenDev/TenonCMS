import { expect, it } from "vitest";
import { setupPageCache } from "./page-cache.ts";

const runtime = "/tenoncms/nuxt/runtime";
const server = `${runtime}/server`;

it("adds the page cache after the host's handlers and plugins, with the build id", () => {
  const options = {
    handlers: [{ route: "/api/hello", handler: "/site/server/api/hello.ts" }],
    plugins: ["/site/server/plugins/own.ts"],
    virtual: {} as Record<string, string>,
  };

  setupPageCache({ options }, runtime, "server", "b1");

  expect(options.handlers.at(-1)).toEqual({ middleware: true, handler: `${server}/page-cache` });
  expect(options.plugins).toEqual(["/site/server/plugins/own.ts", `${server}/page-cache-store`]);
  expect(options.virtual["#tenon/page-cache"]).toBe('export const build = "b1";');
});

it("adds no store plugin on Nitro 3, whose middleware stores the page", () => {
  const options = { handlers: [], plugins: [], virtual: {} };

  setupPageCache({ options }, runtime, "nitro3", "b1");

  const handler = `${runtime}/nitro3/page-cache`;
  expect(options.handlers).toEqual([{ middleware: true, handler }]);
  expect(options.plugins).toEqual([]);
});
