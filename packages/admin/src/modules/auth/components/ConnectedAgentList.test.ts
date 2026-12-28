// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, nextTick, ref, type App } from "vue";
import { client, CmsError, type ConnectedAgent, type Session } from "@/shared/api";
import { useTimeZone } from "@/shared/composables/useTimeZone";
import { i18n } from "@/shared/i18n";
import { sessionKey } from "@/shared/options";
import ConnectedAgentList from "./ConnectedAgentList.vue";

const ed = { id: "e", name: "Ed", email: "ed@example.com" };
const agent = (over: Partial<ConnectedAgent> = {}): ConnectedAgent => ({
  id: "c1",
  name: "Claude Code",
  host: "claude.ai",
  user: { id: "u", name: "Admin", email: "admin@example.com" },
  connectedAt: "2026-12-01T10:00:00.000Z",
  ...over,
});

let app: App | undefined;
let agents: ConnectedAgent[] = [];
const user = ref<Session["user"] | null>(null);

beforeEach(() => {
  i18n.global.locale.value = "en";
  useTimeZone().preferred.value = null;
  agents = [agent()];
  user.value = { id: "u", name: "Admin", email: "admin@example.com", role: "admin" } as never;
  vi.spyOn(client.connectedAgents, "list").mockImplementation(async (options) =>
    options?.all
      ? [...agents, agent({ id: "c2", name: null, host: "cursor.com", user: ed })]
      : agents,
  );
  vi.spyOn(client.connectedAgents, "revoke").mockImplementation(async (id) => {
    agents = agents.filter((a) => a.id !== id);
  });
});
afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const all = <T extends Element>(id: string) => [
  ...document.querySelectorAll<T>(`[data-testid=${id}]`),
];
const one = <T extends Element>(id: string) => all<T>(id)[0]!;
const rows = () => all("connected-agent-row").map((row) => row.textContent ?? "");

async function mount() {
  app = createApp(ConnectedAgentList)
    .use(i18n)
    .provide(sessionKey, { user, load: async () => {}, signOut: async () => {}, expire: () => {} });
  app.mount(document.body.appendChild(document.createElement("div")));
  await vi.waitFor(() => expect(client.connectedAgents.list).toHaveBeenCalled());
  await nextTick();
}

it("lists the caller's agents with name, host and the day they connected", async () => {
  await mount();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  expect(rows()[0]).toContain("Claude Code");
  expect(rows()[0]).toContain("claude.ai");
  expect(rows()[0]).toContain("2026");
  expect(client.connectedAgents.list).toHaveBeenCalledWith({ all: false });
});

it("disconnects an agent after a confirm, and the row goes", async () => {
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  vi.stubGlobal("confirm", confirm);
  await mount();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));

  one<HTMLButtonElement>("connected-agent-revoke").click();
  expect(client.connectedAgents.revoke).not.toHaveBeenCalled();

  one<HTMLButtonElement>("connected-agent-revoke").click();
  await vi.waitFor(() => expect(client.connectedAgents.revoke).toHaveBeenCalledWith("c1"));
  await vi.waitFor(() => expect(rows()).toHaveLength(0));
  expect(document.body.textContent).toMatch(/no agents/i);
});

it("shows the error of a failed call", async () => {
  vi.stubGlobal("confirm", () => true);
  vi.spyOn(client.connectedAgents, "revoke").mockRejectedValue(
    new CmsError(404, { message: "Not Found" }),
  );
  await mount();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  one<HTMLButtonElement>("connected-agent-revoke").click();
  await vi.waitFor(() =>
    expect(document.querySelector("[role=alert]")?.textContent).toContain("Not Found"),
  );
});

it("lists every user's agents with their email for an admin who asks", async () => {
  await mount();
  one<HTMLButtonElement>("connected-agent-all").click();
  await vi.waitFor(() =>
    expect(client.connectedAgents.list).toHaveBeenLastCalledWith({ all: true }),
  );
  await vi.waitFor(() => expect(rows()).toHaveLength(2));
  expect(rows()[1]).toContain("cursor.com");
  expect(rows()[1]).toContain("ed@example.com");
});

it("has no control for every user's agents for an editor", async () => {
  user.value = { ...user.value!, role: "editor" } as never;
  await mount();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  expect(all("connected-agent-all")).toHaveLength(0);
});

it("shows the day an agent connected in the user's time zone and language", async () => {
  useTimeZone().preferred.value = "Pacific/Kiritimati";
  agents = [agent({ connectedAt: "2026-12-01T12:00:00.000Z" })];
  await mount();
  await vi.waitFor(() => expect(rows()[0]).toContain("Dec 2, 2026"));
  i18n.global.locale.value = "de";
  await vi.waitFor(() => expect(rows()[0]).toContain("02.12.2026"));
});
