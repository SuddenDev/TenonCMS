import { defineCollection } from "tenoncms";

export const posts = defineCollection({
  // The admin names a post by its title in lists and page titles.
  titleField: "title",
  // A post's URL. Link fields and links in rich text point to it.
  permalink: "/posts/{slug}",
  fields: {
    title: { type: "text", required: true },
    // Filled from the title on a new post. A saved slug never changes, so URLs stay stable.
    slug: { type: "slug", from: "title", required: true, unique: true },
    image: { type: "image" },
    body: { type: "richtext" },
  },
});
