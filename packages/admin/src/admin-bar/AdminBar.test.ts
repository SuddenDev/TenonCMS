// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, shallowRef, type App } from "vue";
import type { AdminBarContext } from "@core/admin/index.d.ts";
import AdminBar from "./AdminBar.vue";
import type { BarItem } from "./kind";

let app: App | undefined;
let root: HTMLElement;

afterEach(() => {
  app?.unmount();
  root?.remove();
});

const render = (ctx: AdminBarContext) => {
  root = document.createElement("div");
  const el = document.createElement("div");
  const portal = document.createElement("div");
  root.append(el, portal);
  document.body.append(root);
  const context = shallowRef(ctx);
  app = createApp({ render: () => h(AdminBar, { ctx: context.value, root, portal }) });
  app.mount(el);
  return context;
};

const context = (items: BarItem[]): AdminBarContext => ({
  mode: "site",
  position: "bottom-center",
  name: "Example site",
  items,
  edit: false,
  perspective: "drafts",
  dismiss: vi.fn(),
  setEdit: vi.fn(),
  setPerspective: vi.fn(),
});

const labels = () =>
  [...root.querySelectorAll("a, button")].map(
    (el) => el.getAttribute("aria-label") ?? el.textContent!.trim(),
  );

it("renders built-ins, callbacks and custom mounts inline in the supplied order", async () => {
  const onClick = vi.fn();
  const update = vi.fn();
  const unmount = vi.fn();
  const ctx = context([
    { id: "dashboard", label: "Dashboard", href: "/admin", builtIn: true },
    { id: "before", label: "Before edit", onClick },
    { id: "edit", label: "Edit", href: "/admin/presentation" },
    {
      id: "between",
      label: "Between",
      mount(el) {
        const button = document.createElement("button");
        button.textContent = "Between";
        el.append(button);
        return { update, unmount };
      },
    },
    { id: "perspective", label: "Drafts", builtIn: true },
  ]);
  const current = render(ctx);
  expect(labels()).toEqual([
    "Example site",
    "Before edit",
    "Edit",
    "Between",
    "Drafts",
    "Dismiss bar",
  ]);
  [...root.querySelectorAll("button")].find((el) => el.textContent === "Before edit")!.click();
  expect(onClick).toHaveBeenCalledOnce();
  current.value = { ...ctx, perspective: "published" };
  await nextTick();
  expect(update).toHaveBeenCalledWith(current.value);
  app!.unmount();
  app = undefined;
  expect(unmount).toHaveBeenCalledOnce();
});

it("keeps preview controls separate and restores item order when preview exits", async () => {
  const preview = {
    ...context([
      { id: "edit", label: "Back to visual editor", href: "/admin/presentation" },
      { id: "live-edit", label: "Edit preview", builtIn: true },
    ]),
    mode: "preview-tab" as const,
  };
  const current = render(preview);
  expect(labels()).toEqual(["Back to visual editor", "Edit preview", "Exit preview"]);
  current.value = context([
    { id: "edit", label: "Edit", href: "/admin/presentation" },
    { id: "custom", label: "Custom", onClick: vi.fn() },
    { id: "dashboard", label: "Dashboard", href: "/admin", builtIn: true },
  ]);
  await nextTick();
  expect(labels()).toEqual(["Edit", "Custom", "Example site", "Dismiss bar"]);
});

const labelsInOrder = () =>
  [...root.querySelectorAll("a, button, label")].map(
    (el) => el.getAttribute("aria-label") ?? el.textContent!.trim(),
  );

it("renders one flat row in the supplied order, in both modes", async () => {
  const items: BarItem[] = [
    { id: "live-edit", label: "Edit preview", builtIn: true },
    { id: "edit", label: "Back", href: "/admin/presentation" },
  ];
  const current = render({ ...context(items), mode: "preview-tab" });
  expect(labelsInOrder()).toEqual(["Edit preview", "Edit preview", "Back", "Exit preview"]);
  current.value = context([
    { id: "b", label: "B", href: "/b" },
    { id: "a", label: "A", href: "/a" },
  ]);
  await nextTick();
  expect(labels()).toEqual(["B", "A", "Dismiss bar"]);
  expect(root.querySelectorAll("[data-testid=admin-bar-separator]")).toHaveLength(1);
});

it("renders the untouched built-ins as controls and a replacement by id as the host's item", () => {
  render(
    context([
      { id: "dashboard", label: "Dashboard", href: "/admin", builtIn: true },
      { id: "perspective", label: "Drafts", builtIn: true },
      { id: "live-edit", label: "Edit preview", builtIn: true },
    ]),
  );
  expect(labelsInOrder()).toEqual([
    "Example site",
    "Drafts",
    "Edit preview",
    "Edit preview",
    "Dismiss bar",
  ]);
  expect(root.querySelector("[data-testid=admin-bar-edit-switch]")).not.toBeNull();
  app!.unmount();
  root.remove();

  render(
    context([
      { id: "dashboard", label: "Home", href: "/home" },
      { id: "perspective", label: "Mine" },
      { id: "live-edit", label: "Handler", onClick: vi.fn() },
    ]),
  );
  expect(root.querySelector("a[href='/home']")?.getAttribute("aria-label")).toBe("Home");
  expect(root.textContent).toContain("Home");
  expect(root.textContent).not.toContain("Example site");
  expect(root.textContent).not.toContain("Published");
  expect(root.textContent).not.toContain("Drafts");
  expect(root.querySelector("[data-testid=admin-bar-edit-switch]")).toBeNull();
  expect([...root.querySelectorAll("button")].map((b) => b.textContent!.trim())).toEqual(
    expect.arrayContaining(["Mine", "Handler"]),
  );
});

describe("dropdown children", () => {
  const open = async () => {
    root
      .querySelector<HTMLElement>("[data-testid=admin-bar-menu-trigger]")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await vi.waitFor(() =>
      expect(root.querySelector("[data-testid=admin-bar-menu]")).not.toBeNull(),
    );
    await nextTick();
    return root.querySelector("[data-testid=admin-bar-menu]")!;
  };

  it("renders a link, a button and a mount like items", async () => {
    const onClick = vi.fn();
    const unmount = vi.fn();
    const mount = vi.fn((el: HTMLElement) => {
      el.append("custom child");
      return unmount;
    });
    render(
      context([
        {
          id: "menu",
          label: "Menu",
          children: [
            { id: "link", label: "Docs", href: "/docs" },
            { id: "btn", label: "Run", onClick },
            { id: "mnt", label: "Custom", mount },
          ],
        },
      ]),
    );
    const menu = await open();
    const items = [...menu.querySelectorAll("[data-testid=admin-bar-menu-item]")];
    const link = items.find((el) => el.textContent?.includes("Docs"));
    expect(link?.getAttribute("href")).toBe("/docs");
    const run = items.find((el) => el.textContent?.includes("Run"))!;
    run.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    run.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(mount).toHaveBeenCalledOnce();
    expect(menu.textContent).toContain("custom child");
    expect(items).toHaveLength(2);
    // The mount owns its semantics: it is not wrapped in a menu item.
    expect(items.some((el) => el.textContent?.includes("custom child"))).toBe(false);
  });

  it("leave the page visible to screen readers while a menu is open", async () => {
    const page = document.createElement("main");
    document.body.append(page);
    render(
      context([
        { id: "menu", label: "Menu", children: [{ id: "link", label: "Docs", href: "/docs" }] },
        { id: "perspective", label: "Drafts", builtIn: true },
      ]),
    );
    const menus = [
      ["admin-bar-menu-trigger", "admin-bar-menu"],
      ["admin-bar-perspective-trigger", "admin-bar-perspective-menu"],
    ];
    for (const [trigger, menu] of menus) {
      const shown = () => root.querySelector(`[data-testid=${menu}]`);
      root
        .querySelector<HTMLElement>(`[data-testid=${trigger}]`)!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await vi.waitFor(() => expect(shown()).not.toBeNull());
      await nextTick();
      expect(page.hasAttribute("aria-hidden")).toBe(false);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await vi.waitFor(() => expect(shown()).toBeNull());
    }
    page.remove();
  });
});

describe("language", () => {
  afterEach(() => localStorage.clear());

  it("labels the built-ins in the admin language and keeps host labels", async () => {
    localStorage.setItem("tenon-admin-locale", "de");
    render(
      context([
        { id: "edit", label: "Edit", href: "/admin/presentation", builtIn: true },
        { id: "perspective", label: "Drafts", builtIn: true },
        { id: "custom", label: "Custom" },
      ]),
    );
    await nextTick();
    expect(labels()).toEqual(["Bearbeiten", "Entwürfe", "Custom", "Leiste ausblenden"]);
    expect(root.querySelector("[data-testid=admin-bar]")?.getAttribute("aria-label")).toBe(
      "Admin-Leiste",
    );
  });

  it("speaks Canadian French", async () => {
    localStorage.setItem("tenon-admin-locale", "fr-CA");
    render(
      context([
        { id: "perspective", label: "Drafts", builtIn: true },
        { id: "docs", label: { en: "Docs", "fr-CA": "Documentation" }, href: "/docs" },
      ]),
    );
    await nextTick();
    expect(labels()).toEqual(["Brouillons", "Documentation", "Masquer la barre"]);
  });

  it("shows a host label in the admin language, children included", async () => {
    localStorage.setItem("tenon-admin-locale", "de");
    render(
      context([
        { id: "docs", label: { en: "Docs", de: "Doku" }, href: "/docs" },
        {
          id: "menu",
          label: { en: "Menu", de: "Menü" },
          children: [{ id: "c", label: { en: "Child", de: "Kind" }, href: "/c" }],
        },
      ]),
    );
    await nextTick();
    expect(labels()).toEqual(["Doku", "Menü", "Leiste ausblenden"]);
    root
      .querySelector<HTMLElement>("[data-testid=admin-bar-menu-trigger]")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await vi.waitFor(() =>
      expect(root.querySelector("[data-testid=admin-bar-menu]")?.textContent).toContain("Kind"),
    );
  });

  it("names the preview tab's built-ins", async () => {
    localStorage.setItem("tenon-admin-locale", "de");
    render({
      ...context([
        { id: "edit", label: "Back to visual editor", href: "/admin/presentation", builtIn: true },
        { id: "live-edit", label: "Edit preview", builtIn: true },
      ]),
      mode: "preview-tab",
    });
    await nextTick();
    expect(root.textContent).toContain("Zurück zum Editor");
    expect(root.textContent).toContain("Vorschau bearbeiten");
    expect(labels()).toContain("Vorschau beenden");
  });
});
