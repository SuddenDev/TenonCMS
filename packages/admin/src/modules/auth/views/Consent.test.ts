// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { client, CmsError } from "@/shared/api";
import { i18n } from "@/shared/i18n";
import { cleanup, loadViews, render } from "@/tests/render";

beforeAll(loadViews);

const user = { id: "ed", name: "Ed", email: "ed@example.com", role: "editor" };
const CLIENT_ID = "https://claude.ai/oauth/claude-code-client-metadata";
const query = (redirect: string) =>
  `client_id=${encodeURIComponent(CLIENT_ID)}&redirect_uri=${encodeURIComponent(redirect)}&exp=1&sig=abc`;
const LOCAL = query("http://localhost:33418/callback");
const BACK = "http://localhost:33418/callback?code=c1";

beforeEach(() => {
  i18n.global.locale.value = "en";
  vi.spyOn(client, "getSession").mockResolvedValue({ user } as never);
  vi.spyOn(client, "getSchema").mockResolvedValue({ mcp: true });
  vi.spyOn(client, "request").mockRejectedValue(new CmsError(404, {}));
  vi.spyOn(client.oauth, "client").mockResolvedValue({
    client_id: CLIENT_ID,
    client_name: "Claude Code",
  });
  vi.spyOn(client.oauth, "answer").mockResolvedValue({ url: BACK });
  vi.spyOn(window.location, "assign").mockImplementation(() => {});
});
afterEach(cleanup);

const one = (root: HTMLElement, id: string) =>
  root.querySelector<HTMLElement>(`[data-testid=${id}]`);
const ready = (root: HTMLElement) =>
  vi.waitFor(() => expect(one(root, "consent-approve")).not.toBeNull());

it("sends a visitor to the sign-in with the page as the way back", async () => {
  vi.mocked(client.getSession).mockResolvedValue(null);
  const { router } = await render(`/consent?${LOCAL}`);
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/login"));
  const back = String(router.currentRoute.value.query.redirect);
  expect(back.startsWith("/consent?")).toBe(true);
  expect(new URLSearchParams(back.split("?")[1]).get("client_id")).toBe(CLIENT_ID);
  expect(client.oauth.client).not.toHaveBeenCalled();
});

it("shows who asks, where the answer goes and who the agent acts as", async () => {
  const { root } = await render(`/consent?${query("https://claude.ai/api/mcp/auth_callback")}`);
  await ready(root);
  expect(one(root, "consent-client")!.textContent).toContain("Claude Code");
  expect(one(root, "consent-client")!.textContent).toContain("claude.ai");
  expect(one(root, "consent-redirect")!.textContent).toContain("claude.ai");
  expect(root.textContent).toContain(user.email);
  expect(root.textContent).toContain("editor");
  expect(one(root, "consent-warning")).toBeNull();
  expect(client.oauth.client).toHaveBeenCalledWith(CLIENT_ID);
});

it.each(["http://localhost:33418/callback", "http://127.0.0.1:33418/callback"])(
  "warns when the answer goes to this computer: %s",
  async (redirect) => {
    const { root } = await render(`/consent?${query(redirect)}`);
    await ready(root);
    expect(one(root, "consent-warning")).not.toBeNull();
  },
);

it.each([
  ["consent-approve", true],
  ["consent-deny", false],
])("answers with the page's query and sends the browser back: %s", async (button, accept) => {
  const { root } = await render(`/consent?${LOCAL}`);
  await ready(root);
  one(root, button)!.click();
  await vi.waitFor(() => expect(window.location.assign).toHaveBeenCalledWith(BACK));
  const [accepted, sent] = vi.mocked(client.oauth.answer).mock.calls[0]!;
  expect(accepted).toBe(accept);
  expect(Object.fromEntries(new URLSearchParams(sent))).toEqual(
    Object.fromEntries(new URLSearchParams(LOCAL)),
  );
});

it("shows why an answer failed", async () => {
  vi.mocked(client.oauth.answer).mockRejectedValue(
    new CmsError(400, { error_description: "The request expired" }),
  );
  const { root } = await render(`/consent?${LOCAL}`);
  await ready(root);
  one(root, "consent-approve")!.click();
  await vi.waitFor(() =>
    expect(one(root, "consent-error")?.textContent).toContain("The request expired"),
  );
  expect(window.location.assign).not.toHaveBeenCalled();
});

it.each([
  ["without a client id", "redirect_uri=http%3A%2F%2Flocalhost%2Fcb"],
  ["with a redirect that is no URL", `client_id=${encodeURIComponent(CLIENT_ID)}&redirect_uri=x`],
])("offers no answer %s", async (_name, search) => {
  const { root } = await render(`/consent?${search}`);
  await vi.waitFor(() => expect(one(root, "consent-invalid")).not.toBeNull());
  expect(one(root, "consent-approve")).toBeNull();
});

it("offers no answer for a client the site does not know", async () => {
  vi.mocked(client.oauth.client).mockRejectedValue(new CmsError(404, {}));
  const { root } = await render(`/consent?${LOCAL}`);
  await vi.waitFor(() => expect(one(root, "consent-invalid")).not.toBeNull());
  expect(one(root, "consent-approve")).toBeNull();
});

it("tells a user whose role has no agent tools, without an approve button", async () => {
  vi.mocked(client.getSchema).mockResolvedValue({});
  const { root } = await render(`/consent?${LOCAL}`);
  await vi.waitFor(() => expect(one(root, "consent-forbidden")).not.toBeNull());
  expect(one(root, "consent-approve")).toBeNull();
  expect(client.oauth.answer).not.toHaveBeenCalled();
});

it("offers no answer when the session cannot be read", async () => {
  // The page asks before the admin around it, which needs its own answer.
  vi.mocked(client.getSession).mockRejectedValueOnce(new CmsError(500, {}));
  const { root, router } = await render(`/consent?${LOCAL}`);
  await vi.waitFor(() => expect(one(root, "consent-invalid")).not.toBeNull());
  expect(one(root, "consent-approve")).toBeNull();
  expect(router.currentRoute.value.path).toBe("/consent");
});
