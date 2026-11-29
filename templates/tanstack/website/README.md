<!-- @tenon-setup -->

## Make it yours

Start with these files.

| File                    | What it holds                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `cms/blocks.ts`         | The blocks a page is built from: their fields and how they look in the admin.               |
| `src/blocks/`           | One component per block, with the block's name.                                             |
| `src/routes/$.tsx`      | Renders every page by its path, with the header, the menu and the footer.                   |
| `cms/seed.ts`           | The sample content. See below.                                                              |
| `src/styles/site.css`   | The colors and fonts, as CSS variables at the top. Each color is `light-dark(light, dark)`. |
| `src/routes/admin.$.ts` | Serves the admin. Its path MUST match `admin.path` in `tenon.config.ts`.                    |
| `tenon.config.ts`       | The pages and menu presets, the database, media and sign-in.                                |

## Sample content

`cms/seed.ts` fills a new database with two pages, the main menu, the site title and one image. It runs once on each new database, so your first production database gets the sample content too.

How seeds run: [Seed](https://tenoncms.com/docs/core/operations/lifecycle-hooks#seed).

To remove it once the site has its own content:

1. In `tenon.config.ts`, delete the `seed` option, the `seed` import and the `siteName()` function.
2. Delete `cms/seed.ts` and `cms/seed.webp`.

The content in your database stays.

## Next steps

- Add a block: define it in `cms/blocks.ts`, add its component to `src/blocks/` and to `blocks` in `src/routes/$.tsx`.
- Read the [docs](https://tenoncms.com/docs) for pages, menus, live preview and more.
