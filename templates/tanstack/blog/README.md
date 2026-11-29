<!-- @tenon-setup -->

## Make it yours

Start with these files.

| File                         | What it holds                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| `cms/collections/posts.ts`   | The fields of a post: a title, an image and the text.                                       |
| `src/routes/index.tsx`       | The home page. It lists the posts.                                                          |
| `src/routes/posts/$slug.tsx` | The page of one post.                                                                       |
| `src/routes/__root.tsx`      | The HTML shell, the header and the footer.                                                  |
| `src/styles/site.css`        | The colors and fonts, as CSS variables at the top. Each color is `light-dark(light, dark)`. |
| `src/routes/admin.$.ts`      | Serves the admin. Its path MUST match `admin.path` in `tenon.config.ts`.                    |
| `tenon.config.ts`            | The collections, the database, media and sign-in.                                           |

## Next steps

- Add a field to `cms/collections/posts.ts`, then show it in `src/routes/posts/$slug.tsx`.
- Read the [docs](https://tenoncms.com/docs) for fields, media, live preview and more.
