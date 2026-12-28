// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { client, type Session } from "@/shared/api";
import { useAdminLocale } from "@/shared/i18n";
import { nextTick } from "vue";
import { cleanup, fill, render, submit, loadViews } from "@/modules/auth/components/render";

beforeAll(loadViews);

const roles = [
  { name: "admin", label: { en: "Admin" } },
  { name: "editor", label: { en: "Editor" } },
];
const invite = {
  id: "i1",
  email: "new@b.co",
  role: "editor",
  invitedBy: "u1",
  expiresAt: "2026-10-31T00:00:00.000Z",
  createdAt: "2026-10-24T00:00:00.000Z",
  expired: false,
};

function signIn(role: string) {
  const user = {
    id: "u1",
    name: "Ada",
    email: "ada@b.co",
    role,
    createdAt: "2026-10-01T00:00:00.000Z",
  };
  vi.spyOn(client, "getSession").mockResolvedValue({ user } as unknown as Session);
  vi.spyOn(client, "getSchema").mockResolvedValue({
    collections: {},
    globals: {},
    roles,
    email: false,
  } as never);
  vi.spyOn(client.preview, "enter").mockResolvedValue();
  vi.spyOn(client.invites, "list").mockResolvedValue([invite]);
  vi.spyOn(client, "request").mockImplementation(async (path: string) =>
    path === "/auth/admin/list-users" ? { users: [user], total: 1 } : {},
  );
}

beforeEach(() => {
  useAdminLocale().locale.value = "en";
  document.cookie = "tenon-preview=drafts";
});
afterEach(cleanup);

it("shows users and invites to an admin", async () => {
  signIn("admin");
  const { root } = await render("/users");
  await vi.waitFor(() => expect(root.textContent).toContain("new@b.co"));
  expect(root.textContent).toContain("ada@b.co");
  expect(root.textContent).toContain("Invited");
  expect(root.querySelector('a[href="/cms/users"]')).not.toBeNull();
});

it("hides the Users screen from other roles", async () => {
  signIn("editor");
  const { router, root } = await render("/users");
  await vi.waitFor(() => expect(router.currentRoute.value.path).not.toBe("/users"));
  expect(root.querySelector('a[href="/cms/users"]')).toBeNull();
  expect(client.invites.list).not.toHaveBeenCalled();
});

const result = {
  invite: { ...invite, id: "i2", email: "ed@b.co", role: "editor" },
  link: "http://localhost:3000/cms/invite?token=t",
  sent: false,
};

it("opens a user in a pane with the role as a dropdown", async () => {
  signIn("admin");
  const { root } = await render("/users/u1");
  await vi.waitFor(() => expect(root.querySelector("select#user-role")).not.toBeNull());
  const select = root.querySelector<HTMLSelectElement>("select#user-role")!;
  expect(select.value).toBe("admin");
  expect([...select.options].map((o) => o.value)).toEqual(["admin", "editor"]);
});

it("names the user in the question before a deactivation", async () => {
  signIn("admin");
  const ben = {
    id: "u2",
    name: "Ben",
    email: "ben@b.co",
    role: "editor",
    createdAt: invite.createdAt,
  };
  vi.spyOn(client, "request").mockImplementation(async (path: string) =>
    path === "/auth/admin/list-users" ? { users: [ben], total: 1 } : {},
  );
  const { root } = await render("/users/u2");
  useAdminLocale().locale.value = "fr-CA";
  const button = () =>
    [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Désactiver");
  await vi.waitFor(() => expect(button()).toBeDefined());
  button()!.click();
  await vi.waitFor(() =>
    expect(document.querySelector("[role=alertdialog]")?.textContent).toContain(
      "Toutes les sessions de Ben",
    ),
  );
});

it("invites without email and shows the link to copy", async () => {
  signIn("admin");
  const create = vi.spyOn(client.invites, "create").mockResolvedValue(result);
  const { root, router } = await render("/users/new");
  await vi.waitFor(() => expect(root.querySelector("#new-user-email")).not.toBeNull());
  await fill(root, "#new-user-email", "ed@b.co");
  submit(root);
  await vi.waitFor(() =>
    expect(create).toHaveBeenCalledWith({
      email: "ed@b.co",
      role: "editor",
      url: `${location.origin}/cms/invite`,
    }),
  );
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/users/invites/i2"));
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLInputElement>("[data-testid=user-link]")?.value).toBe(
      result.link,
    ),
  );
});

it("creates a user with a generated password", async () => {
  signIn("admin");
  const request = vi.mocked(client.request);
  const { root, router } = await render("/users/new");
  await vi.waitFor(() => expect(root.textContent).toContain("Set password"));
  const tab = root.querySelector<HTMLButtonElement>("[data-testid=new-user-create-tab]")!;
  tab.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  await vi.waitFor(() => expect(root.querySelector("#new-user-name")).not.toBeNull());
  await fill(root, "#new-user-email", "ed@b.co");
  await fill(root, "#new-user-name", "Ed");
  root.querySelector<HTMLButtonElement>('[aria-label="Generate a random password"]')!.click();
  await nextTick();
  const password = root.querySelector<HTMLInputElement>("#new-user-password")!;
  expect(password.type).toBe("text");
  expect(password.value).toHaveLength(20);
  request.mockImplementation(async (path: string) =>
    path === "/auth/admin/create-user"
      ? { user: { id: "u2", name: "Ed" } }
      : path === "/auth/admin/list-users"
        ? { users: [], total: 0 }
        : {},
  );
  submit(root);
  await vi.waitFor(() =>
    expect(request).toHaveBeenCalledWith("/auth/admin/create-user", {
      method: "POST",
      body: { email: "ed@b.co", name: "Ed", password: password.value, role: "editor" },
    }),
  );
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/users/u2"));
});

const eve = {
  id: "u3",
  name: "Eve",
  email: "eve@b.co",
  role: "editor",
  createdAt: "2026-10-01T12:00:00.000Z",
};
const one = (id: string) => document.querySelector<HTMLElement>(`[data-testid=${id}]`);

/** Signs in as an admin next to Eve. `remove` answers the request that removes her. */
function withEve(remove: () => Promise<unknown>) {
  signIn("admin");
  let users = [eve];
  return vi.spyOn(client, "request").mockImplementation(async (path: string) => {
    if (path === "/auth/admin/list-users") return { users, total: users.length };
    if (path !== "/auth/admin/remove-user") return {};
    await remove();
    users = [];
    return {};
  });
}

async function removeEve() {
  const { router } = await render("/users/u3");
  await vi.waitFor(() => expect(one("user-remove")).not.toBeNull());
  one("user-remove")!.click();
  await vi.waitFor(() => expect(one("confirm-action")).not.toBeNull());
  one("confirm-action")!.click();
  return router;
}

it("goes back to the list after a user is removed", async () => {
  const request = withEve(async () => {});
  const router = await removeEve();
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/users"));
  expect(request).toHaveBeenCalledWith("/auth/admin/remove-user", {
    method: "POST",
    body: { userId: "u3" },
  });
});

it("stays on the user and shows the error when removing fails", async () => {
  withEve(() => Promise.reject(new Error("Cannot remove Eve")));
  const router = await removeEve();
  const left = vi.fn();
  router.afterEach(left);
  await vi.waitFor(() => expect(document.body.textContent).toContain("Cannot remove Eve"));
  await new Promise((done) => setTimeout(done, 50));
  expect(left).not.toHaveBeenCalled();
  expect(router.currentRoute.value.path).toBe("/users/u3");
  expect(one("user-remove")).not.toBeNull();
});

function inKiritimati() {
  vi.mocked(client.getSession).mockResolvedValue({
    user: { id: "u1", name: "Ada", role: "admin", timezone: "Pacific/Kiritimati" },
  } as unknown as Session);
}

it("shows the day a user joined in the reader's time zone and language", async () => {
  withEve(async () => {});
  inKiritimati();
  await render("/users/u3");
  await vi.waitFor(() => expect(one("user-date")?.textContent).toBe("Oct 2, 2026"));
  useAdminLocale().locale.value = "de";
  await vi.waitFor(() => expect(one("user-date")?.textContent).toBe("02.10.2026"));
});

it("shows the days of an invite in the reader's time zone and language", async () => {
  signIn("admin");
  inKiritimati();
  vi.mocked(client.invites.list).mockResolvedValue([
    {
      ...invite,
      createdAt: "2026-10-24T12:00:00.000Z",
      expiresAt: "2026-10-31T12:00:00.000Z",
    },
  ]);
  await render("/users/invites/i1");
  await vi.waitFor(() => expect(one("invite-created")?.textContent).toBe("Oct 25, 2026"));
  expect(one("invite-expires")?.textContent).toBe("Nov 1, 2026");
  useAdminLocale().locale.value = "de";
  await vi.waitFor(() => expect(one("invite-expires")?.textContent).toBe("01.11.2026"));
});
