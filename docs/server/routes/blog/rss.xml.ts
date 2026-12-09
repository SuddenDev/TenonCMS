import { queryCollection } from "@nuxt/content/server";

/** The blog as an RSS 2.0 feed, newest post first. The build writes it to a file. */
export default defineEventHandler(async (event) => {
  const { url, name } = getSiteConfig(event);
  const posts = await queryCollection(event, "blog").order("date", "DESC").all();

  const items = posts.map((post) => {
    const link = escapeXml(new URL(post.path, url).href);

    return `<item>
  <title>${escapeXml(post.title)}</title>
  <link>${link}</link>
  <guid>${link}</guid>
  <pubDate>${new Date(post.date).toUTCString()}</pubDate>
  <description>${escapeXml(post.description)}</description>
</item>`;
  });

  setHeader(event, "content-type", "application/rss+xml; charset=utf-8");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>${escapeXml(`${name} blog`)}</title>
<link>${escapeXml(new URL("/blog", url).href)}</link>
<description>Release notes and articles about Tenon.</description>
<language>en</language>
${items.join("\n")}
</channel>
</rss>
`;
});

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
