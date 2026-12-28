import { expect, it } from "vitest";
import { useBusy } from "./useBusy";

it("keeps the message of a failed action, and clears it on the next run", async () => {
  const { busy, error, run } = useBusy();

  await run(() => Promise.reject(new Error("offline")));
  expect(error.value).toBe("offline");
  expect(busy.value).toBe(false);

  await run(async () => {});
  expect(error.value).toBe("");
});

it("ignores a call while an action runs", async () => {
  const { busy, run } = useBusy();
  let finish = () => {};
  let second = false;

  const first = run(() => new Promise<void>((resolve) => (finish = resolve)));
  await run(async () => void (second = true));
  expect(busy.value).toBe(true);
  expect(second).toBe(false);

  finish();
  await first;
  expect(busy.value).toBe(false);
});

it("shows the text its caller makes of a failure", async () => {
  const { error, run } = useBusy(() => "");

  await run(() => Promise.reject(new Error("cancelled")));
  expect(error.value).toBe("");
});
