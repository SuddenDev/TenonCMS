import { afterEach, expect, it, vi } from "vitest";
import { useCopy } from "./useCopy";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("reports a copy for two seconds after the browser confirmed the write", async () => {
  vi.useFakeTimers();
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const { copied, copy } = useCopy();

  await copy("secret");
  expect(writeText).toHaveBeenCalledExactlyOnceWith("secret");
  expect(copied.value).toBe(true);

  vi.advanceTimersByTime(2000);
  expect(copied.value).toBe(false);
});

it("rejects and reports no copy when the browser refuses the write", async () => {
  vi.stubGlobal("navigator", {
    clipboard: { writeText: () => Promise.reject(new Error("denied")) },
  });
  const { copied, copy } = useCopy();

  await expect(copy("secret")).rejects.toThrow("denied");
  expect(copied.value).toBe(false);
});
