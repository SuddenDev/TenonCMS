import { beforeEach, expect, it, vi } from "vitest";
import { ForbiddenError } from "../../errors.ts";

const cms = vi.hoisted(() => ({ withSession: vi.fn() }));
vi.mock("astro:middleware", () => ({ defineMiddleware: (handler: unknown) => handler }));
vi.mock("#tenon/config", () => ({ default: cms }));
vi.mock("tenoncms", () => import("../../errors.ts"));
vi.mock("tenoncms/client", () => import("../../client/index.ts"));
vi.stubGlobal("__TENON_JOBS__", false);

const { onRequest } = await import("./middleware.ts");

const send = () => {
  const url = new URL("https://site.test/about");
  const next = vi.fn(async () => new Response("page"));
  const context = { url, request: new Request(url), locals: {}, isPrerendered: false };
  return { next, answer: Promise.resolve(onRequest(context as never, next)) };
};

beforeEach(() => void cms.withSession.mockReset());

it.each([401, 403] as const)("answers %i for a credential that is not valid", async (status) => {
  cms.withSession.mockRejectedValue(new ForbiddenError(status));
  const { next, answer } = send();

  expect(await answer).toMatchObject({ status });
  expect(next).not.toHaveBeenCalled();
});

it("passes on any other error", async () => {
  cms.withSession.mockRejectedValue(new Error("no database"));

  await expect(send().answer).rejects.toThrow("no database");
});
