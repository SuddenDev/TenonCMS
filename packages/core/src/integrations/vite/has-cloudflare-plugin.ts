import type { PluginOption } from "vite";

/**
 * Whether `plugins` holds `@cloudflare/vite-plugin`, at any depth of nested arrays. A promised plugin does not count,
 * because `cloudflare()` returns its plugins directly.
 */
export function hasCloudflarePlugin(plugins: PluginOption[] | undefined): boolean {
  return (plugins ?? []).some((plugin) =>
    Array.isArray(plugin)
      ? hasCloudflarePlugin(plugin)
      : !!plugin && "name" in plugin && plugin.name === "vite-plugin-cloudflare",
  );
}
