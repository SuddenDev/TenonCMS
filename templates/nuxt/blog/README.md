<!-- @tenon-setup -->

## Make it yours

Start with these files.

| File                         | What it holds                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| `cms/collections/posts.ts`   | The fields of a post: a title, an image and the text.                                       |
| `app/pages/index.vue`        | The home page. It lists the posts.                                                          |
| `app/pages/posts/[slug].vue` | The page of one post.                                                                       |
| `app/app.vue`                | The header and footer around every page.                                                    |
| `app/assets/site.css`        | The colors and fonts, as CSS variables at the top. Each color is `light-dark(light, dark)`. |
| `tenon.config.ts`            | The collections, the database, media and sign-in.                                           |

## Next steps

- Add a field to `cms/collections/posts.ts`, then show it in `app/pages/posts/[slug].vue`.
- Read the [docs](https://tenoncms.com/docs) for fields, media, live preview and more.
