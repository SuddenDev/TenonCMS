// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { client, type Session } from "@/shared/api";
import { pendingConfirm } from "@/shared/composables/useAction";
import { i18n } from "@/shared/i18n";
import { cleanup, loadViews, render, submit } from "@/modules/auth/components/render";

// The manifest reader is covered in core. Here every chosen file is an archive.
vi.mock("../../../../../core/src/transfer/format", async (original) => ({
  ...(await original<object>()),
  readArchiveManifest: async () => ({ format: "tenon", version: 2 }),
}));

beforeAll(loadViews);
beforeEach(() => {
  i18n.global.locale.value = "en";
  const user = { id: "u1", name: "Ada", email: "ada@b.co", role: "admin" };
  vi.spyOn(client, "getSession").mockResolvedValue({ user } as unknown as Session);
  vi.spyOn(client, "getSchema").mockResolvedValue({ collections: {}, globals: {} } as never);
  vi.spyOn(client.preview, "enter").mockResolvedValue();
  vi.spyOn(client, "import").mockResolvedValue({ cms_documents: 1, media: 0 } as never);
});
afterEach(cleanup);

const counts = { tables: {}, media: { files: 0, bytes: 0 } };

// Chooses a file, submits the form and waits for the dialog.
async function chooseAndSubmit(unknown: string[]) {
  vi.spyOn(client, "checkImport").mockResolvedValue({
    errors: [],
    unknown,
    deletes: counts,
    writes: counts,
  });
  const { router, root } = await render("/backup");
  await vi.waitFor(() => expect(root.querySelector("input[type=file]")).not.toBeNull());
  const input = root.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(input, "files", { value: [new File(["zip"], "backup.zip")] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await nextTick();
  submit(root);
  await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
  return { router, root };
}
const confirmButton = () =>
  document.querySelector<HTMLButtonElement>("[data-testid=confirm-action]");

it("names content the schema does not have before the import, and skips it", async () => {
  await chooseAndSubmit(["global:footer"]);

  expect(client.checkImport).toHaveBeenCalledWith(expect.anything(), {
    mode: "replace",
    skipUnknown: true,
  });
  expect(document.body.textContent).toContain("global:footer");
  confirmButton()!.click();
  await vi.waitFor(() => expect(client.import).toHaveBeenCalled());
  expect(vi.mocked(client.import).mock.calls[0]![1]).toMatchObject({ skipUnknown: true });
});

it("skips nothing when the schema has everything in the file", async () => {
  await chooseAndSubmit([]);

  confirmButton()!.click();
  await vi.waitFor(() => expect(client.import).toHaveBeenCalled());
  expect(vi.mocked(client.import).mock.calls[0]![1]).toMatchObject({ skipUnknown: false });
});

describe("while an import runs", () => {
  // Starts an import that the test ends itself.
  async function start() {
    const view = await chooseAndSubmit([]);
    let resolve!: (counts: never) => void;
    let reject!: (error: Error) => void;
    vi.mocked(client.import).mockReturnValue(
      new Promise<never>((yes, no) => ((resolve = yes), (reject = no))),
    );
    confirmButton()!.click();
    await vi.waitFor(() => expect(client.import).toHaveBeenCalled());
    return { ...view, resolve, reject };
  }
  const outcome = (root: HTMLElement) =>
    root.querySelector("[data-testid=import-outcome]")?.textContent?.trim();
  // Whether the browser would ask before it closes the tab.
  const asksOnClose = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

  it("shows the upload from its start, then the import", async () => {
    vi.mocked(client.getSchema).mockResolvedValue({
      collections: { media: { fields: {} } },
      globals: {},
    } as never);
    const { root, resolve } = await start();
    const button = root.querySelector("[data-testid=import-submit]")!;
    expect(button.textContent).toContain("Uploading… 0 %");

    const { onProgress } = vi.mocked(client.import).mock.calls[0]![1]!;
    onProgress!({ loaded: 3, total: 3 });
    await nextTick();
    expect(button.textContent).toContain("Importing…");

    resolve({ cms_documents: 1, media: 0 } as never);
    await vi.waitFor(() => expect(outcome(root)).toBe("Imported 1 entries and 0 media files"));
    expect(button.textContent?.trim()).toBe("Import");
  });

  it("shows the error of a failed import and ends the loading state", async () => {
    const { root, reject } = await start();
    reject(new Error("The archive could not be read"));

    await vi.waitFor(() => expect(outcome(root)).toBe("The archive could not be read"));
    expect(root.querySelector("form")!.getAttribute("aria-busy")).toBe("false");
    expect(asksOnClose()).toBe(false);
  });

  it("asks before the tab closes, also after the editor opened another page", async () => {
    expect(asksOnClose()).toBe(false);
    const { router, resolve } = await start();
    expect(asksOnClose()).toBe(true);

    const left = router.push("/users");
    await vi.waitFor(() => expect(pendingConfirm.value).toBeDefined());
    pendingConfirm.value!.answer(true);
    await left;
    expect(asksOnClose()).toBe(true);

    resolve({ cms_documents: 1, media: 0 } as never);
    await vi.waitFor(() => expect(asksOnClose()).toBe(false));
  });

  it("stays on the page on a no, and leaves without a question once the import ended", async () => {
    const { router, root, resolve } = await start();
    const stayed = router.push("/users");
    await vi.waitFor(() => expect(pendingConfirm.value).toBeDefined());
    pendingConfirm.value!.answer(false);
    await stayed;
    expect(router.currentRoute.value.path).toBe("/backup");

    resolve({ cms_documents: 1, media: 0 } as never);
    await vi.waitFor(() => expect(outcome(root)).toBeDefined());
    await router.push("/users");
    expect(pendingConfirm.value).toBeUndefined();
    expect(router.currentRoute.value.path).not.toBe("/backup");
  });
});
