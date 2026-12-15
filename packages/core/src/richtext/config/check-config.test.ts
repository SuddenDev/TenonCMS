import { getSchema, Node } from "@tiptap/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clientRef } from "../../admin/config.ts";
import type { Schema } from "../../schema/index.ts";
import { RICHTEXT_FEATURES, richtextSchema } from "../runtime/extensions.ts";
import { checkRichtextConfig } from "./check-config.ts";

vi.mock("@tiptap/core", async (importOriginal) => {
  const core = await importOriginal<typeof import("@tiptap/core")>();
  return { ...core, getSchema: vi.fn(core.getSchema) };
});

const posts = (allowed?: string[]): Schema => ({
  collections: { posts: { fields: { body: { type: "richtext", allowed } } } },
});
const callout = {
  schema: Node.create({ name: "callout", group: "block", content: "heading+" }),
  client: clientRef("./callout.ts"),
};

describe("rich text config check", () => {
  beforeEach(() => void vi.mocked(getSchema).mockClear());

  it("builds no Tiptap schema for fields with built-in features only", () => {
    checkRichtextConfig(posts(), {});
    checkRichtextConfig(posts(["bold"]), { callout });
    expect(getSchema).not.toHaveBeenCalled();
  });

  // The check relies on it: a built-in feature never needs another one.
  it.each(RICHTEXT_FEATURES)("builds a valid schema with only %s", (feature) => {
    const classes = [
      { name: "a", label: "A", on: "block" },
      { name: "b", label: "B", on: "text" },
    ] as const;
    expect(() => richtextSchema({ allowed: [feature], classes })).not.toThrow();
  });

  it("rejects a field without a feature that its extension needs", () => {
    expect(() => checkRichtextConfig(posts(["callout"]), { callout })).toThrow(/heading/);
    expect(() => checkRichtextConfig(posts(["callout", "heading"]), { callout })).not.toThrow();
  });
});
