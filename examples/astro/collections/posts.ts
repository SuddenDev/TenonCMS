import { defineCollection, ValidationError } from "tenoncms";
import { seo } from "tenoncms/presets";

export const posts = defineCollection({
  label: "Posts",
  nav: { group: "Blog", icon: "newspaper" },
  localized: true,
  schedule: true,
  titleField: "title",
  orderable: true,
  thumbnailField: "hero",
  permalink: "/posts/{slug}",
  // Authors write and change their own posts; editors and admins change every post and delete.
  access: {
    create: ["admin", "editor", "author"],
    update: ({ user }) => (user?.role === "author" ? { createdBy: user.id } : true),
    delete: ["admin", "editor"],
  },
  fields: {
    title: {
      type: "text",
      required: true,
      placeholder: "Title",
      maxLength: 120,
      hooks: { beforeChange: [({ value }) => value?.trim()] },
    },
    slug: {
      type: "slug",
      from: "title",
      required: true,
      unique: true,
      description: "Lowercase letters, digits and dashes. Filled from the title when empty.",
    },
    author: { type: "relation", collection: "authors", label: "Author" },
    date: { type: "datetime", label: "Date" },
    category: { type: "select", options: ["news", "guide"], default: "news" },
    featured: { type: "boolean" },
    featuredNote: {
      type: "text",
      label: "Featured note",
      required: true,
      condition: { featured: true },
    },
    hero: { type: "image", localized: false, folder: "posts", image: { sizes: [480, 960, 1440] } },
    body: { type: "textarea" },
    ...seo({ title: "{title} – Blog · {site.title}" }).fields,
  },
  hooks: {
    beforeChange: {
      // Fills an empty SEO description from the body. An editor's own text stays.
      seoDescription: ({ data }) =>
        data.seo?.description || !data.body
          ? data
          : { ...data, seo: { ...data.seo, description: excerpt(data.body, 150) } },
      featuredNeedsAuthor: ({ data }) => {
        if (data.featured && !data.author)
          throw new ValidationError({ author: "Featured posts need an author" });
      },
    },
  },
});

/** The start of `text` with collapsed whitespace, cut at a word within `max` characters. */
function excerpt(text: string, max: number) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max).replace(/\s+\S*$/, "")}…`;
}
