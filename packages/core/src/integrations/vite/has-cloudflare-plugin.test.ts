import { describe, expect, it } from "vitest";
import { hasCloudflarePlugin } from "./has-cloudflare-plugin.ts";

describe("hasCloudflarePlugin", () => {
  it("finds the plugin in the nested array that cloudflare() returns", () => {
    expect(
      hasCloudflarePlugin([{ name: "a" }, [[{ name: "vite-plugin-cloudflare" }, { name: "b" }]]]),
    ).toBe(true);
  });

  it("ignores other plugins, falsy entries and a missing list", () => {
    expect(hasCloudflarePlugin([{ name: "vite-plugin-cloudflare:dev" }, false, null])).toBe(false);
    expect(hasCloudflarePlugin(undefined)).toBe(false);
  });
});
