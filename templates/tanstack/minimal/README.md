<!-- @tenon-setup -->

## Make it yours

Start with these files.

| File                    | What it holds                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `src/routes/index.tsx`  | The page. It reads the site title from Settings in the admin.                               |
| `src/styles/site.css`   | The colors and fonts, as CSS variables at the top. Each color is `light-dark(light, dark)`. |
| `src/routes/admin.$.ts` | Serves the admin. Its path MUST match `admin.path` in `tenon.config.ts`.                    |
| `tenon.config.ts`       | The database, media and sign-in. Add your collections here.                                 |

## Next steps

- Add a collection to `tenon.config.ts`, then read it in `src/routes/index.tsx`.
- Read the [docs](https://tenoncms.com/docs) for collections, fields, media and more.
