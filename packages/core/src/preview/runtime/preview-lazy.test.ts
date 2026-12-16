// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => vi.fn());
vi.mock("idiomorph", () => {
  loaded("live preview");
  return { Idiomorph: { morph: vi.fn() } };
});
vi.mock("./admin-bar.ts", () => {
  loaded("admin bar");
  return { startAdminBar: () => ({ stop: () => {}, setEdit: () => {} }) };
});

// Live preview and admin bar behavior is covered in preview.test.ts. This file stays separate for the module mocks.
it("loads no editor code for a visitor without a session, and the admin bar for one with a session", async () => {
  const { preview } = await import("../index.ts");
  window.name = "";
  const stop = preview({ admin: "/admin" });
  await vi.dynamicImportSettled();
  expect(loaded).not.toHaveBeenCalled();
  stop();

  document.cookie = "tenon-session=1; path=/";
  const stopEditor = preview({ admin: "/admin" });
  await vi.dynamicImportSettled();
  expect(loaded.mock.calls).toEqual([["admin bar"]]);
  stopEditor();
});
