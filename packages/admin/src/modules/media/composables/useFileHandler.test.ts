// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { useFileHandler } from "./useFileHandler";

const scopes: ReturnType<typeof effectScope>[] = [];
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
  vi.restoreAllMocks();
});

function handler(onFilesReady: Parameters<typeof useFileHandler>[0]) {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(() => useFileHandler(onFilesReady))!;
}

describe("useFileHandler", () => {
  it("preserves relative paths and skips system files for a dropped directory", async () => {
    const ready = vi.fn();
    const files = handler(ready);
    const photo = Object.assign(new File(["image"], "photo.jpg", { type: "image/jpeg" }), {
      relativePath: "trip/images/photo.jpg",
    });
    await files.processDroppedFiles([photo, new File([], ".DS_Store"), new File([], "cache.tmp")]);
    expect(ready).toHaveBeenCalledWith([photo]);
    expect(photo.relativePath).toBe("trip/images/photo.jpg");
  });

  it("shows the error of a failed callback and clears it on the next selection", async () => {
    const ready = vi.fn().mockRejectedValueOnce(new Error("Upload failed"));
    const files = handler(ready);
    expect(await files.processDroppedFiles([new File([], "first.txt")])).toEqual([]);
    expect(files.error.value?.message).toBe("Upload failed");
    await files.processDroppedFiles([new File([], "second.txt")]);
    expect(files.error.value).toBeNull();
  });

  it("processes directory dialog selections through the same callback", async () => {
    const ready = vi.fn();
    const files = handler(ready);
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    files.openDirectoryDialog();
    const input = click.mock.contexts[0] as HTMLInputElement;
    expect(input.webkitdirectory).toBe(true);
    const photo = new File([], "photo.jpg", { type: "image/jpeg" });
    Object.defineProperty(photo, "webkitRelativePath", { value: "trip/photo.jpg" });
    Object.defineProperty(input, "files", { value: [photo] });
    input.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    expect(ready.mock.calls[0][0][0].relativePath).toBe("trip/photo.jpg");
  });
});
