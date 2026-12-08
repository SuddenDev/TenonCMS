import type { Core } from "../cms/runtime/types.ts";
import { outerScope } from "../cms/runtime/operation-context.ts";
import { seoMeta } from "../helpers/seo-meta.ts";
import { linkTitleKey } from "../links/runtime/title-key.ts";
import type { Collection } from "../schema/index.ts";
import type { LlmsContent, LlmsLink } from "./config/types.ts";
import { pageDocuments } from "./page-documents.ts";
import { generalSettings, isSiteNoindex } from "./site.ts";

type Row = Record<string, any>;

/**
 * The `llms.txt` of the site (llmstxt.org): the `general` title, else the host, and tagline, then one section per
 * collection with the pages of the sitemap in the default locale. No pages while the `seo` settings say `noindex`.
 * The host's `llms.content` runs last. Then a section without links is left out, and URLs become absolute against
 * `site.url`, else `origin`.
 */
export async function llmsText(core: Core, origin: string) {
  const base = core.site.url ?? origin;
  const general: Row | undefined = await generalSettings(core);
  const cms = core.localApi(outerScope({ user: null, perspective: "published" }));
  const pages = (await isSiteNoindex(core))
    ? []
    : await pageDocuments(cms, core.schema.collections);

  const generated: LlmsContent = {
    title: general?.title || new URL(base).host,
    summary: general?.tagline || undefined,
    sections: pages.map(({ name, entry, docs }) => ({
      collection: name,
      title: labelOf(name, entry),
      links: docs.filter((doc) => doc.permalink).map((doc) => pageLink(doc, entry, general)),
    })),
  };
  const content =
    core.llms && core.llms.content
      ? await core.llms.content({ cms, content: generated })
      : generated;
  return llmsTxt(content, base);
}

// The description is the page's own or its collection's template, not the site's default, which every page shares.
function pageLink(doc: Row, entry: Collection, general: Row | undefined): LlmsLink {
  const key = linkTitleKey(entry);
  const title = key && typeof doc[key] === "string" && doc[key] ? doc[key] : doc.permalink;
  const seo = entry.fields.seo;
  const templates = seo?.type === "group" ? seo.templates : undefined;
  const { description } = seoMeta(doc, { general, templates });
  return { title, url: doc.permalink, description };
}

function labelOf(name: string, entry: Collection) {
  const label = typeof entry.label === "string" ? entry.label : Object.values(entry.label ?? {})[0];
  return label || name.charAt(0).toUpperCase() + name.slice(1);
}

function llmsTxt({ title, summary, sections }: LlmsContent, base: string) {
  const lines = [`# ${oneLine(title)}`];
  if (summary) lines.push("", `> ${oneLine(summary)}`);
  for (const section of sections) {
    if (!section.links.length) continue;
    lines.push("", `## ${oneLine(section.title)}`, "");
    for (const link of section.links) {
      const text = oneLine(link.title).replace(/[\\[\]]/g, "\\$&");
      const url = new URL(link.url, base).href.replace(/\(/g, "%28").replace(/\)/g, "%29");
      const note = link.description ? `: ${oneLine(link.description)}` : "";
      lines.push(`- [${text}](${url})${note}`);
    }
  }
  return lines.join("\n") + "\n";
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
