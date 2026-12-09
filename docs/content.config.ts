import { defineCollection, defineContentConfig, z } from "@nuxt/content";

// Docus defines the `docs` collection. Nuxt Content merges this file with it.
export default defineContentConfig({
  collections: {
    blog: defineCollection({
      type: "page",
      source: "blog/*.md",
      schema: z.object({
        date: z.date(),
        category: z.string(),
        image: z.string(),
        authors: z.array(
          z.object({
            name: z.string(),
            to: z.string().optional(),
            target: z.string().optional(),
            avatar: z.object({ src: z.string(), alt: z.string().optional() }).optional(),
          }),
        ),
      }),
    }),
  },
});
