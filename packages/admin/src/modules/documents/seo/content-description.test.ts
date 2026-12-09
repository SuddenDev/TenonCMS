import { expect, it } from "vitest";
import type { Fields } from "../../../../../core/src/schema";
import { contentDescription } from "./content-description";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (...content: unknown[]) => ({ type: "doc", content });

const fields = {
  title: { type: "text" },
  seo: {
    type: "group",
    editor: "seo",
    fields: { description: { type: "textarea" } },
  },
  body: { type: "richtext" },
  sections: {
    type: "blocks",
    blocks: {
      hero: { fields: { heading: { type: "text" }, intro: { type: "textarea" } } },
      text: { fields: { content: { type: "richtext" } } },
    },
  },
} as unknown as Fields;

it("joins the text of rich text and text areas in field order, also inside blocks", () => {
  const data = {
    title: "Ignored title",
    seo: { description: "Ignored own description" },
    body: doc(
      { type: "heading", content: [{ type: "text", text: "Ignored heading" }] },
      paragraph("First."),
    ),
    sections: [
      { id: "1", blockType: "hero", heading: "Ignored", intro: "Second." },
      { id: "2", blockType: "text", content: doc(paragraph("Third.")) },
    ],
  };

  expect(contentDescription(fields, data, 160)).toBe("First. Second. Third.");
});

it("cuts long text at a word boundary with an ellipsis", () => {
  const data = { body: doc(paragraph("alpha beta gamma delta")) };

  expect(contentDescription(fields, data, 15)).toBe("alpha beta…");
});

it("returns an empty string for a document without text", () => {
  expect(contentDescription(fields, { sections: [{ id: "1", blockType: "unknown" }] }, 160)).toBe(
    "",
  );
  expect(contentDescription(fields, {}, 160)).toBe("");
});
