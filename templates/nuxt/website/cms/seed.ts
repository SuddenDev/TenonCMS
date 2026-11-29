import type { LocalApi } from "tenoncms";
import photo from "./seed.webp?bytes";

/**
 * Fills a new database with the starter content: the site title, two pages, the menu and one image. Runs once per
 * database without content, so a new production database gets it too. Remove `seed` from tenon.config.ts once the
 * site has its own content, then delete this file and seed.webp.
 */
export async function seed(cms: LocalApi, siteName: string) {
  await cms.setGlobal("general", { title: siteName });

  const upload =
    cms.media &&
    (await cms.media.upload(photo, { filename: "clouds.webp", mimeType: "image/webp" }));
  if (upload)
    await cms.media!.update(upload.id, { alt: "Soft clouds drift across a pastel sky over water" });
  const image = (caption: string) =>
    upload
      ? [{ blockType: "image", image: upload.id, caption: doc(paragraph(caption, ...credit)) }]
      : [];

  const about = await cms.create("pages", {
    title: "About",
    content: [
      {
        blockType: "hero",
        title: "About",
        intro: "Say who you are and what you do. Visitors read this page before they get in touch.",
      },
      {
        blockType: "text",
        title: "The short version",
        body: doc(
          paragraph(
            "This is a text block. It holds rich text: paragraphs, lists and links. The title on the left is optional.",
          ),
          paragraph(
            "Write two or three short paragraphs. Lead with what you do, then say who it is for.",
          ),
          list("What you do", "Who you do it for", "How to reach you"),
          paragraph(
            "Questions? Write to ",
            link("hello@example.com", "mailto:hello@example.com"),
            ".",
          ),
        ),
      },
      ...image("The caption is optional. Leave it empty and it does not show."),
    ],
  });

  await cms.create("pages", {
    title: "Home",
    slug: "index",
    content: [
      {
        blockType: "hero",
        title: "A small website you can edit in place.",
        intro:
          "This page is built from blocks. Sign in to change the text, swap the image or add a section.",
        links: [
          { label: "Open the admin", link: { href: "/admin" } },
          { label: "About this site", link: { reference: { collection: "pages", id: about.id } } },
        ],
      },
      ...image("An image block. Upload a new image in the admin to replace it."),
      {
        blockType: "list",
        title: "How it fits together",
        intro: "Each part below is a file in your project and a place in the admin.",
        items: [
          {
            title: "Pages",
            text: "Each page is a document with a path. This one is /.",
            note: "pagesPreset()",
          },
          {
            title: "Blocks",
            text: "The sections of a page. Add, remove or reorder them.",
            note: "cms/blocks.ts",
          },
          {
            title: "Menu",
            text: "The links in the header. Edit them under Settings.",
            note: "menuPreset()",
          },
          {
            title: "Media",
            text: "Uploaded images, served in the size each layout needs.",
            note: "<TenonImage>",
          },
          {
            title: "SEO",
            text: "A title, a description and a share image for every page.",
            note: "useTenonSeo()",
          },
          {
            title: "Live preview",
            text: "Edit a page and watch it change here before you publish.",
            note: "edit()",
          },
        ],
      },
    ],
  });

  await cms.setGlobal("mainMenu", {
    items: [
      { blockType: "link", link: { reference: { collection: "pages", id: about.id } } },
      { blockType: "link", label: "Contact", link: { href: "mailto:hello@example.com" } },
    ],
  });
}

// Tiptap JSON, the format of a `richtext` field.
type Inline = string | ReturnType<typeof link>;
const toNode = (part: Inline) => (typeof part === "string" ? { type: "text", text: part } : part);
const doc = (...content: object[]) => ({ type: "doc", content });
const paragraph = (...parts: Inline[]) => ({ type: "paragraph", content: parts.map(toNode) });
const link = (text: string, href: string) => ({
  type: "text",
  text,
  marks: [{ type: "link", attrs: { href } }],
});
const list = (...items: string[]) => ({
  type: "bulletList",
  content: items.map((item) => ({ type: "listItem", content: [paragraph(item)] })),
});

const credit: Inline[] = [
  " Photo by ",
  link(
    "Smithsonian",
    "https://unsplash.com/@smithsonian?utm_source=unsplash&utm_medium=referral&utm_content=creditCopyText",
  ),
  " on ",
  link(
    "Unsplash",
    "https://unsplash.com/photos/soft-clouds-drift-across-a-pastel-sky-over-water-oUvoYlq2J_s?utm_source=unsplash&utm_medium=referral&utm_content=creditCopyText",
  ),
  ".",
];
