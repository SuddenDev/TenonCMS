import type { LocalApi } from "../cms/api/local-api.ts";
import type { Core } from "../cms/runtime/types.ts";
import { ForbiddenError } from "../errors.ts";

type Row = Record<string, any>;

/**
 * The pages of `/sitemap.xml` and `/llms.txt`, by collection: the published documents of each collection with a
 * `permalink` and without `sitemap: false`, without those with `seo.noindex`. Each document carries its `permalink`.
 * @param cms The visitor's API. A collection whose read rule denies visitors adds nothing.
 */
export async function pageDocuments(
  cms: LocalApi,
  collections: Core["schema"]["collections"],
  read: { alternates?: boolean } = {},
) {
  const pages = [];
  for (const [name, entry] of Object.entries(collections)) {
    if (!entry.permalink || entry.sitemap === false) continue;
    // ponytail: one read of every document, split into sitemap index files past 50,000 URLs.
    const docs = await readable(
      cms.find(name, { populate: false, permalink: true, richtext: "json", ...read }),
    );
    pages.push({ name, entry, docs: docs.filter((doc) => doc.seo?.noindex !== true) });
  }
  return pages;
}

async function readable(read: Promise<Row[]>) {
  try {
    return await read;
  } catch (error) {
    if (error instanceof ForbiddenError) return [];
    throw error;
  }
}
