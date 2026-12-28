# tenoncms admin

The Vue admin and the admin bar. Core builds both into its package and serves them. Nothing outside this package imports its source: a host mounts the admin with `mountAdmin()` and the bar with `mountAdminBar()`. Requests use the [shared client](shared/api.ts). Validation, access and persistence belong to [core](../../core/src/README.md).

| Folder       | Responsibility                                                                    | Start here                       |
| ------------ | --------------------------------------------------------------------------------- | -------------------------------- |
| `index.ts`   | `mountAdmin()`: the app, its router and the plugin contract.                      | [index.ts](index.ts)             |
| `router.ts`  | Every route of the admin.                                                         | [router.ts](router.ts)           |
| `shell/`     | The layout, the navigation, the menu and the pages of the host.                   | [default.vue](shell/default.vue) |
| `modules/`   | One folder per feature.                                                           | The table below                  |
| `shared/`    | Code that names no feature: the client, components, composables, i18n and tokens. | [api.ts](shared/api.ts)          |
| `admin-bar/` | The bar on the pages of the site. It is its own bundle.                           | [index.ts](admin-bar/index.ts)   |
| `tests/`     | Helpers for the tests.                                                            | [render.ts](tests/render.ts)     |

| Module          | Responsibility                                                                     |
| --------------- | ---------------------------------------------------------------------------------- |
| `api-keys/`     | API keys: list, create and revoke.                                                 |
| `auth/`         | Sign-in, sign-up, password reset, invites, the account settings.                   |
| `backup/`       | Export, CSV and restore.                                                           |
| `documents/`    | Collections, documents and globals. See its [README](modules/documents/README.md). |
| `jobs/`         | The job queue and its tasks.                                                       |
| `media/`        | The media library and the file fields. See its [README](modules/media/README.md).  |
| `preview/`      | The preview with the editor next to it.                                            |
| `settings/`     | The Settings page.                                                                 |
| `translations/` | The translations of the site.                                                      |
| `users/`        | Users, roles and invites.                                                          |

## Structure

```text
src/
  App.vue main.ts index.ts router.ts style.css env.d.ts
  admin-bar/
  shell/                        default.vue is the layout
    components/                 the header menus, the content menu, the page title
    composables/useMenu.ts
    host-page.ts route-meta.ts
  tests/render.ts
  modules/
    <module>/
      views/                    routed pages
      components/               every other .vue file
      composables/              useX.ts
      <domain>.ts               logic, API calls and injection keys
    documents/
      views/ components/ composables/
      fields/                   the field inputs, with richtext/ and seo/
      levels/                   nesting: levels, parents and moves between them
      table/                    the table view
  shared/
    components/{ui,pane,data-table,logo}/
    composables/ i18n/ api.ts options.ts utils.ts theme.css
```

`documents` is one module with three feature folders, because the editor, the fields, the levels and the table import each other in both directions.

## Rules

1. `views/` holds the components that `router.ts` imports, and nothing else.
2. `components/` holds every other `.vue` file. `composables/` holds the files whose main export is `useX`.
3. Plain `.ts` files for domain logic, API calls and injection keys sit at the root of the module or the feature folder.
4. A feature folder exists only when a module has several features. It has the shape of a module without `views/`.
5. Code that two modules use stays with the module that owns the concept. It moves to `shared/` only when it names no domain concept.
6. The direction is `shell` → `modules` → `shared` → core. `shared/` MUST NOT import a module.
7. A module imports another one only along these edges: `documents → media`, `preview → documents`, `backup → documents`, `translations → documents` and `users → auth`.
8. No barrels, except shadcn's `ui/*/index.ts` and `pane/index.ts`. Import the owning file.
9. Routes stay in `router.ts`, menu entries in `shell/composables/useMenu.ts`. There is no registration API.
10. Links to collections, documents and globals go through `collectionPath()`, `documentPath()` and `globalPath()` in `shared/options.ts`.

`oxlint` checks rules 6 and 7 for imports through `@/` (`no-restricted-imports` in `.oxlintrc.json`). A relative import across modules is not caught. One exception is listed there: `settings/views/Settings.vue` reads `useSettings()` from `shell/composables/useMenu.ts`.

## What must not break

- The entries `index.ts` and `admin-bar/index.ts`, their exports `mountAdmin` and `mountAdminBar`, and the output names `mount.js` and `bar.js`.
- `.input` and `.btn` in `style.css`. Host HTML uses them.
- The `@source` lines in `admin-bar/style.css`. They name `Icon.vue`, `Themed.vue` and three `ui/` folders, and a moved file drops its styles without an error.
- String paths in `vi.mock()`, `import.meta.glob` and the CSS imports of `style.css`. The typecheck does not find them, so run the tests after a move.
- The admin bar MUST NOT import the admin's i18n or the icon list. It imports single Lucide icons, to stay small.
