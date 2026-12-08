import type { LocalApi } from "../../cms/api/local-api.ts";
import type { RobotsRule } from "../../helpers/robots-txt.ts";
import type { SitemapEntry } from "../../helpers/sitemap-xml.ts";

export type { RobotsRule, SitemapEntry };

/** The `sitemap` option of `defineCms()`. */
export type SitemapOptions = {
  /**
   * Gets the generated entries and returns the sitemap's. Add your own routes, drop or change entries. `cms` reads as
   * a visitor. Relative URLs become absolute against the site URL.
   * @example
   * entries: ({ entries }) => [...entries, { url: "/contact" }]
   */
  entries?: (args: {
    cms: LocalApi;
    entries: SitemapEntry[];
  }) => SitemapEntry[] | Promise<SitemapEntry[]>;
};

/** The `robots` option of `defineCms()`. */
export type RobotsOptions = {
  /**
   * Gets the default groups and returns the file's. The `Sitemap:` line follows them while the sitemap is on.
   * @example
   * rules: ({ rules }) => [...rules, { userAgent: "GPTBot", disallow: ["/"] }]
   */
  rules?: (args: { cms: LocalApi; rules: RobotsRule[] }) => RobotsRule[] | Promise<RobotsRule[]>;
};

/** One link of `llms.txt`. */
export type LlmsLink = {
  title: string;
  /** The page URL. A relative URL becomes absolute against the site URL. */
  url: string;
  /** One line about the page. */
  description?: string;
};

/** One `##` section of `llms.txt`. A section without links is left out of the file. */
export type LlmsSection = {
  /** The collection of a generated section. Missing in a section the host adds. */
  collection?: string;
  /** The heading: the collection's label, else its name. */
  title: string;
  links: LlmsLink[];
};

/** The parts of `llms.txt`: the `#` title, the `>` summary and the sections. */
export type LlmsContent = {
  title: string;
  summary?: string;
  sections: LlmsSection[];
};

/** The `llms` option of `defineCms()`. */
export type LlmsOptions = {
  /**
   * Gets the generated content and returns the file's. Add sections, drop or change links. `cms` reads as a visitor.
   * @example
   * content: ({ content }) => ({ ...content, sections: [...content.sections, { title: "Docs", links: [{ title: "API", url: "/api" }] }] })
   */
  content?: (args: { cms: LocalApi; content: LlmsContent }) => LlmsContent | Promise<LlmsContent>;
};
