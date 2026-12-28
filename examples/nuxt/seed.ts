import type { LocalApi } from "tenoncms";

type SeedPage = { title: string; children?: SeedPage[] };

const pages: SeedPage[] = [
  {
    title: "Services",
    children: [
      {
        title: "Web development",
        children: [
          {
            title: "Frontend",
            children: [
              { title: "Vue", children: [{ title: "Nuxt" }, { title: "Pinia" }] },
              { title: "React" },
              { title: "Svelte" },
            ],
          },
          { title: "Backend", children: [{ title: "Node.js" }, { title: "Databases" }] },
          { title: "Hosting" },
        ],
      },
      { title: "Design", children: [{ title: "Branding" }, { title: "Prototyping" }] },
      { title: "Consulting" },
    ],
  },
  {
    title: "Company",
    children: [{ title: "Team" }, { title: "Careers", children: [{ title: "Open positions" }] }],
  },
  { title: "Contact" },
];

/** Creates pages up to five levels deep. Runs once, on a database without content. */
export async function seed({ cms }: { cms: LocalApi }): Promise<void> {
  await createPages(cms, pages);
}

// Lists without a custom order show the newest first, so the last page is created first.
async function createPages(cms: LocalApi, level: SeedPage[], parent?: string): Promise<void> {
  for (const { title, children = [] } of level.toReversed()) {
    const page = await cms.create("pages", {
      title,
      parent,
      content: [{ blockType: "text", body: `This is the ${title} page.` }],
    });
    await createPages(cms, children, page.id);
  }
}
