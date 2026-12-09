import { queryCollection } from "@nuxt/content/server";

/** The blog pages for the sitemap. The source of Docus lists only the `docs` collection. */
export default defineSitemapEventHandler(async (event) => {
  const posts = await queryCollection(event, "blog").select("path", "date").all();

  return [{ loc: "/blog" }, ...posts.map((post) => ({ loc: post.path, lastmod: post.date }))];
});
