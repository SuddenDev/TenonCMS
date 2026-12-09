// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { client, type Session } from "@/shared/api";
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
  const { root } = await render("/backup");
  await vi.waitFor(() => expect(root.querySelector("input[type=file]")).not.toBeNull());
  const input = root.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(input, "files", { value: [new File(["zip"], "backup.zip")] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await nextTick();
  submit(root);
  await vi.waitFor(() => expect(confirmButton()).not.toBeNull());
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
