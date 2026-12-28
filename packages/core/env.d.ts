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

// The Workers runtime, with the binding of the CMS object.
declare module "cloudflare:workers" {
  export const env: {
    CMS: import("./src/integrations/cloudflare/object-stub.ts").DurableObjectNamespace;
  };
  export function waitUntil(promise: Promise<unknown>): void;
}

// h3 v2 of a Nuxt host on Nitro 3. Core installs h3 v1, for Nuxt hosts on Nitro 2.
declare module "nitro/h3" {
  type Event = {
    req: Request & {
      runtime?: { cloudflare?: { env: any } };
    };
    waitUntil(promise: Promise<unknown>): void;
  };
  type Middleware = (event: Event, next: () => unknown) => unknown;
  export function defineHandler(handler: (event: Event) => unknown): typeof handler;
  export function defineMiddleware(middleware: Middleware): Middleware;
  export function toResponse(value: unknown, event: Event): Response | Promise<Response>;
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
