import { afterEach, expect, it, vi } from "vitest";
import { client } from "@/shared/api";
import { useNestedCounts } from "./useNestedCounts";

afterEach(() => void vi.restoreAllMocks());

const talks = { nested: { parent: "parent" }, fields: {} } as never;
const ids = (count: number) => Array.from({ length: count }, (_, i) => `d${i}`);

it("counts more than 100 documents in requests of 100 ids", async () => {
  const sent = vi
    .spyOn(client, "countNested")
    .mockImplementation((async (_: string, batch: string[]) =>
      Object.fromEntries(batch.map((id) => [id, 1]))) as never);
  const { counts, refresh } = useNestedCounts(
    "talks",
    () => talks,
    () => ({ locale: "de", fallback: true }),
  );

  await refresh(ids(150));

  expect(sent.mock.calls.map(([, batch]) => batch.length)).toEqual([100, 50]);
  expect(sent).toHaveBeenCalledWith("talks", ids(100), { locale: "de", fallback: true });
  expect(Object.keys(counts.value)).toHaveLength(150);
});

it("keeps the counts it has when a request fails", async () => {
  const sent = vi.spyOn(client, "countNested").mockResolvedValue({ d0: 2 } as never);
  const { counts, refresh } = useNestedCounts(
    "talks",
    () => talks,
    () => ({}),
  );
  await refresh(["d0"]);

  sent.mockRejectedValue(new Error("Offline"));
  await refresh(["d0"]);

  expect(counts.value).toEqual({ d0: 2 });
});

it("sends no request for a collection that is not nested", async () => {
  const sent = vi.spyOn(client, "countNested");
  const { refresh } = useNestedCounts(
    "talks",
    () => ({ fields: {} }) as never,
    () => ({}),
  );

  await refresh(["d0"]);

  expect(sent).not.toHaveBeenCalled();
});
