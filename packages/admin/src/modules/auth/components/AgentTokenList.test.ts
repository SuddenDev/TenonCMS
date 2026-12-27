// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, nextTick, ref, type App } from "vue";
import { client, CmsError, type AgentToken, type Session } from "@/shared/api";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import { i18n } from "@/shared/i18n";
import { sessionKey } from "@/shared/options";
import AgentTokenList from "./AgentTokenList.vue";

const DAY = 86_400;
const token = (over: Partial<AgentToken> = {}): AgentToken => ({
  id: "t1",
  name: "Claude Code",
  start: "tnat_abcdef",
  user: { id: "u", name: "Admin", email: "admin@example.com" },
  createdAt: "2026-12-01T10:00:00.000Z",
  lastUsedAt: null,
  expiresAt: "2027-03-01T10:00:00.000Z",
  ...over,
});

let app: App | undefined;
let tokens: AgentToken[] = [];
const user = ref<Session["user"] | null>(null);

beforeEach(() => {
  i18n.global.locale.value = "en";
  useTimeZone().preferred.value = null;
  tokens = [token()];
  user.value = { id: "u", name: "Admin", email: "admin@example.com", role: "admin" } as never;
  vi.spyOn(client.agentTokens, "list").mockImplementation(async (options) =>
    options?.all ? [...tokens, token({ id: "t2", name: "Ed's", user: ed })] : tokens,
  );
  vi.spyOn(client.agentTokens, "revoke").mockImplementation(async (id) => {
    tokens = tokens.filter((t) => t.id !== id);
  });
  vi.spyOn(client.agentTokens, "create").mockImplementation(async ({ name }) => {
    const created = token({ id: "t3", name });
    tokens = [...tokens, created];
    return { ...created, token: "tnat_secret" };
  });
});
afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ed = { id: "e", name: "Ed", email: "ed@example.com" };
const all = <T extends Element>(id: string) => [
  ...document.querySelectorAll<T>(`[data-testid=${id}]`),
];
const one = <T extends Element>(id: string) => all<T>(id)[0]!;
const rows = () => all("agent-token-row").map((row) => row.textContent ?? "");

async function mount() {
  app = createApp(AgentTokenList)
    .use(i18n)
    .provide(sessionKey, { user, load: async () => {}, signOut: async () => {}, expire: () => {} });
  app.mount(document.body.appendChild(document.createElement("div")));
  await vi.waitFor(() => expect(client.agentTokens.list).toHaveBeenCalled());
  await nextTick();
}

async function fill(id: string, value: string, event = "input") {
  const el = one<HTMLInputElement>(id);
  el.value = value;
  el.dispatchEvent(new Event(event, { bubbles: true }));
  await nextTick();
}

it("lists the caller's tokens with name, start and expiry", async () => {
  await mount();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  expect(rows()[0]).toContain("Claude Code");
  expect(rows()[0]).toContain("tnat_abcdef");
  expect(rows()[0]).toContain("2027");
  expect(rows()[0]).toMatch(/never used/i);
  expect(client.agentTokens.list).toHaveBeenCalledWith({ all: false });
});

it("creates a token with a name and a lifetime, then shows the secret once", async () => {
  await mount();
  await fill("agent-token-name", "Cursor");
  await fill("agent-token-expiry", "30", "change");
  one("agent-token-create")
    .closest("form")!
    .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

  await vi.waitFor(() =>
    expect(client.agentTokens.create).toHaveBeenCalledWith({ name: "Cursor", expiresIn: 30 * DAY }),
  );
  await vi.waitFor(() => expect(one<HTMLInputElement>("key-secret")?.value).toBe("tnat_secret"));
  expect(rows()).toHaveLength(2);
  expect(one<HTMLInputElement>("agent-token-name").value).toBe("");
});

it("revokes a token after a confirm, and the row goes", async () => {
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  vi.stubGlobal("confirm", confirm);
  await mount();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));

  one<HTMLButtonElement>("agent-token-revoke").click();
  expect(client.agentTokens.revoke).not.toHaveBeenCalled();

  one<HTMLButtonElement>("agent-token-revoke").click();
  await vi.waitFor(() => expect(client.agentTokens.revoke).toHaveBeenCalledWith("t1"));
  await vi.waitFor(() => expect(rows()).toHaveLength(0));
  expect(confirm).toHaveBeenCalledTimes(2);
});

it("shows the error of a failed call", async () => {
  vi.spyOn(client.agentTokens, "create").mockRejectedValue(
    new CmsError(400, { message: "The name is too long" }),
  );
  await mount();
  await fill("agent-token-name", "x");
  one("agent-token-create")
    .closest("form")!
    .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await vi.waitFor(() =>
    expect(document.querySelector("[role=alert]")?.textContent).toContain("The name is too long"),
  );
});

it("lists every user's tokens with their email for an admin who asks", async () => {
  await mount();
  one<HTMLButtonElement>("agent-token-all").click();
  await vi.waitFor(() => expect(client.agentTokens.list).toHaveBeenLastCalledWith({ all: true }));
  await vi.waitFor(() => expect(rows()).toHaveLength(2));
  expect(rows()[1]).toContain("ed@example.com");
});

it("has no control for every user's tokens for an editor", async () => {
  user.value = { ...user.value!, role: "editor" } as never;
  await mount();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  expect(all("agent-token-all")).toHaveLength(0);
});

it("shows the days of expiry and last use in the user's time zone and language", async () => {
  useTimeZone().preferred.value = "Pacific/Kiritimati";
  tokens = [
    token({ expiresAt: "2099-03-01T12:00:00.000Z", lastUsedAt: "2026-12-05T12:00:00.000Z" }),
  ];
  await mount();
  await vi.waitFor(() => expect(rows()[0]).toContain("Mar 2, 2099"));
  expect(rows()[0]).toContain("Dec 6, 2026");
  i18n.global.locale.value = "de";
  await vi.waitFor(() => expect(rows()[0]).toContain("02.03.2099"));
});
