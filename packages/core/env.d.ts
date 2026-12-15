/// <reference types="astro/client" />

// Type stubs for the runtime files in src/astro and src/nuxt/runtime. They are compiled by the
// host framework, where these modules exist. Only core's own typecheck reads this file.

// The host's config file. Framework adapters alias `#tenon/config` to it.
declare module "#tenon/config" {
  const cms: import("./src/index.ts").Cms<import("./src/schema.ts").Schema>;
  export default cms;
}

// The CMS behind the Nuxt module's `/_tenon` handler and jobs task. See `src/integrations/nuxt/lib/cloudflare.ts`.
declare module "#tenon/server-cms" {
  const cms: typeof import("#tenon/config").default;
  export default cms;
}

// The build id for the Nuxt module's page cache. See `src/integrations/nuxt/lib/page-cache.ts`.
declare module "#tenon/page-cache" {
  export const build: string;
}

// The Workers runtime, with the binding of the CMS object.
declare module "cloudflare:workers" {
  export const env: {
    CMS: import("./src/integrations/cloudflare/object-stub.ts").DurableObjectNamespace;
  };
  export function waitUntil(promise: Promise<unknown>): void;
}

declare module "#app" {
  export * from "nuxt/app";
}

declare module "#components" {
  export const NuxtLink: import("vue").Component;
}

declare namespace App {
  interface Locals {
    tenon: typeof import("#tenon/config").default;
  }
}

declare module "#tenon/client-registry" {
  const registry: Record<string, () => Promise<unknown>>;
  export default registry;
}
