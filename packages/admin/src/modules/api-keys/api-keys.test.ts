import { expect, it } from "vitest";
import { schema } from "@/shared/api";
import { gridGroups } from "./api-keys";

it("labels a global whose name holds a colon", () => {
  schema.value = {
    collections: {},
    globals: { "tenon:structure": { label: "Content structure", fields: {} } },
  } as never;
  const rows = gridGroups().flatMap((g) => g.rows);
  expect(rows).toContainEqual(
    expect.objectContaining({ target: "global:tenon:structure", label: "Content structure" }),
  );
});
