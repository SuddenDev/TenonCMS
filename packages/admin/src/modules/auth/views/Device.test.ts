// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { client, CmsError } from "@/shared/api";
import { i18n } from "@/shared/i18n";
import { cleanup, loadViews, render } from "@/tests/render";

beforeAll(loadViews);

const user = { id: "ed", name: "Ed", email: "ed@example.com", role: "editor" };

beforeEach(() => {
  i18n.global.locale.value = "en";
  vi.spyOn(client, "getSession").mockResolvedValue({ user } as never);
  vi.spyOn(client, "getSchema").mockResolvedValue({});
  vi.spyOn(client, "request").mockRejectedValue(new CmsError(404, {}));
  vi.spyOn(client.device, "verify").mockResolvedValue(undefined as never);
});
afterEach(cleanup);

const one = (root: HTMLElement, id: string) =>
  root.querySelector<HTMLElement>(`[data-testid=${id}]`);

it("asks to approve the code of a signed-in user", async () => {
  const { root } = await render("/device?user_code=ABCD");
  await vi.waitFor(() => expect(one(root, "device-approve")).not.toBeNull());
  expect(client.device.verify).toHaveBeenCalledWith("ABCD");
  expect(one(root, "device-invalid")).toBeNull();
});

it("offers no answer when the session cannot be read", async () => {
  // The page asks before the admin around it, which needs its own answer.
  vi.mocked(client.getSession).mockRejectedValueOnce(new CmsError(500, {}));
  const { root, router } = await render("/device?user_code=ABCD");
  await vi.waitFor(() => expect(one(root, "device-invalid")).not.toBeNull());
  expect(one(root, "device-approve")).toBeNull();
  expect(client.device.verify).not.toHaveBeenCalled();
  expect(router.currentRoute.value.path).toBe("/device");
});
