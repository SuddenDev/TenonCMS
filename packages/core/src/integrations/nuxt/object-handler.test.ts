import { expect, it, vi } from "vitest";

const stub = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("nitro/h3", () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock("tenoncms/cloudflare", () => ({ cmsObjectStub: () => stub }));

import handler from "./runtime/nitro3/object-handler.ts";

it("gives the object a real Request for one that Nuxt wraps in a proxy", async () => {
  // workerd reads the internal state of a `Request`, which a proxy does not have. So does `Request.prototype.url`.
  const url = Object.getOwnPropertyDescriptor(Request.prototype, "url")!.get!;
  stub.fetch.mockImplementation(async (request: Request) =>
    Response.json({ url: url.call(request), body: await request.text() }),
  );
  const request = new Request("http://site.test/_tenon/posts", { method: "POST", body: "text" });
  const req = new Proxy(request, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  const response = await (handler as unknown as (event: object) => Promise<Response>)({ req });

  expect(await response.json()).toEqual({ url: "http://site.test/_tenon/posts", body: "text" });
});
