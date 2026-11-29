# The CLI

Two commands: `npm create tenoncms` starts a project, and `tenon` backs it up, restores it, upgrades it and manages its users. Both need Node 24 or newer.

`tenon` comes with the `tenoncms` package, so every project that has `tenoncms` has it: `npx tenon backup`. `npx tenoncms backup` is the same command. Remove `@tenoncms/cli` if a project still has it; it was the old home of the command.

## Create a project

```sh
npm create tenoncms
```

It asks one question at a time: the folder, the site name (default `Tenon`, written to `site.name` in `tenon.config.ts`), the framework (Astro, Nuxt, TanStack Start or standalone), the template, where it will run, the database, where media files go, how images are resized, how the CMS sends email, how people sign in to the admin, the package manager, and whether to install dependencies and start a git repository. The database and media questions offer only what works where the site runs, and a question with one answer is skipped. The first answer is the default.

| Runs on                 | Database                                                                                | Media                                    |
| ----------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------- |
| Node                    | SQLite / Turso (libSQL: a local file, or Turso by URL), Postgres, PGlite, `node:sqlite` | Local disk (`./.uploads`), S3 bucket, R2 |
| Vercel                  | SQLite / Turso (a file in development, Turso on Vercel), Postgres                       | S3-compatible bucket, R2                 |
| Cloudflare (Astro only) | Durable Object                                                                          | R2                                       |

The templates:

- `minimal` (the default): one static page with buttons to the admin and the docs, and no collections. It shows the site title from Settings, the one value it reads from the CMS. It has the same look as `blog` and `website`, and follows the system's light or dark setting without a switch. Standalone has no site, so its `minimal` is the admin alone.
- `blog`: a `posts` collection with a title, an image and rich text, and two pages. The home page counts and lists the posts and names the files to change next; each post has its own page. It has the same look and light/dark switch as `website`. Standalone's `blog` is the collection alone.
- `website` (Astro, Nuxt and TanStack Start): pages from `pagesPreset` with four blocks (hero, image, text and list) in `cms/blocks.ts`, a main menu, and one route that renders any page by its path. A seed in `cms/seed.ts` fills a new database with a Home and an About page, the menu, the site title and one image. The Home page explains how these parts fit together. The colors and fonts are CSS variables at the top of `site.css`; each color is `light-dark(light, dark)`. A switch in the header picks light or dark and remembers it, and the first visit follows the system setting. The project's `README.md` says how to remove the sample content.

Every project gets a `README.md`: the stack, the variables to set, how to start it, the files to change first and the next steps. The variables are the same notes the wizard prints at the end.

R2 on Cloudflare uses the bucket binding `MEDIA`. On Node and Vercel it uses API keys: `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in `.env.example`, and the bucket needs [CORS](./media.md#s3-and-r2), as with S3. The optional `R2_PREFIX` and `S3_PREFIX` keep every file in one folder of the bucket, so several sites can share it.

The standalone starter reads `TENON_CMS_URL` into `auth.baseURL`. Set it with `TENON_SITE_URL` when a site on another origin reads the CMS, as in [the headless example](../../examples/headless-site/README.md).

Images offer the [providers](./media.md#image-providers) that work where the site runs. On Node the default is IPX, which adds `ipx` (and sharp) to `package.json`. On Vercel it is none, and on Cloudflare the Images binding. Hosted providers add their URL variable to `.env.example`; Vercel Image Optimization also needs [`images` in the Vercel config](./media.md#vercel). Each choice writes `images: { provider: … }` next to `storage` in `media`.

Email offers none (the default), SMTP or Cloudflare Email Service. SMTP adds `nodemailer` to `package.json`, an `email` block with `smtp()` to `tenon.config.ts`, and `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM` to `.env.example`. It uses TLS on port 465. For STARTTLS, set `SMTP_PORT` to 587. Cloudflare Email Service adds `cloudflareEmail()` to `tenon.config.ts`; the sender's domain MUST be onboarded to Email Service. On Cloudflare it uses the `send_email` binding `EMAIL` in `wrangler.jsonc` and adds `EMAIL_FROM` to `.dev.vars.example`. On Node and Vercel it uses the REST API and adds `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_API_TOKEN` and `EMAIL_FROM` to `.env.example`. See [Email](./email.md).

Sign-in offers any mix of password (the default), passkey, magic link and email code. At least one is required. See [Sign-in methods](./auth-and-access.md#sign-in-methods).

- Password alone writes nothing: it is core's default. Without password, `tenon.config.ts` gets `emailAndPassword: { enabled: false }`.
- Passkey adds `@better-auth/passkey` to `package.json` and its plugin to `tenon.config.ts`.
- Magic link and email code add `magicLink()` and `emailOTP()` from `tenoncms/auth`. They need [email](./email.md): choose an email adapter, or add one later. Until then, `npx tenon users recover <email>` prints a sign-in link.

Every question has a flag, so it also runs without a terminal:

```sh
npm create tenoncms my-site -- --site-name "My Site" --framework nuxt --target node --database postgres --storage s3 --images imgix --email smtp --auth passkey,magic-link --pm pnpm --yes
```

It writes the database, media and secret straight into `tenon.config.ts`, the adapter and env schema into `astro.config.ts` (Astro), and the variables they read into `.env.example`, one block per database, storage and so on. `.env` (`.dev.vars` on Cloudflare) is a copy with a random `TENON_SECRET`. On Cloudflare, `wrangler.jsonc` names the Worker after the folder and its R2 bucket `<name>-media`, so two sites on one account stay apart, and `astro.config.ts` turns Astro sessions off, so no KV namespace is needed. Fill in what it says, run `dev`, open `/admin` and create the first admin.

The config reads `site: { url: TENON_SITE_URL }`, the public origin to set in production; it is also the CMS origin for sign-in and admin links. Leave it commented out in development so the adapter detects the server's current URL. In Nuxt it is `NUXT_TENON_SITE_URL`, like every other variable. Core reads no env var itself.

## Back up

```sh
npx tenon backup
```

It shows what the backup will hold, suggests a file name like `tenon-my-site-2026-11-12-1530.zip`, and writes it. The backup is a [full backup](./backup.md#full-backup): content, versions, media files, users, API keys and jobs.

- `--dry-run` shows the counts and the file name, and writes nothing.
- `--out <file>` sets the name without asking. `--yes` takes the suggestion.
- `--content-only` leaves users and API keys out. `--no-media` leaves the media files out.

## Restore

```sh
npx tenon restore tenon-my-site-2026-11-12-1530.zip
```

It checks the backup first and shows what it deletes and what it writes. Then it offers to back up the current data, and asks once more. **A restore replaces all data, users included, and cannot be undone.** Everyone is signed out.

- `--dry-run` stops after the check.
- `--yes` skips the questions; it is required without a terminal. `--backup` backs up first anyway.
- A full backup restores only into the same kind of database and the same `tenoncms` version. The check says what differs.

## Users

```sh
npx tenon users create editor@example.com
npx tenon users recover admin@example.com
npx tenon users list
npx tenon users deactivate editor@example.com
npx tenon users remove editor@example.com
```

`users create` invites a user. It asks for the email and picks the role from a list of the configured roles: `admin` for the first user, else `editor` by default. It prints the invite link, and emails it as well when [email](./email.md) is set up. Without email it warns first: pass the link on yourself.

- `--role <role>` sets the role without asking. The link points to `/invite` under the config's `admin.path`. With `admin: false` there is no invite page, so `users create` fails; use `--password`.
- `--password` creates the user at once instead, with a name and a password it asks for. It needs a terminal and works on the local project only.
- With `--url`, the invite goes through a deployed instance. It needs `tenon login` as an admin.

`users recover` prints a link that signs the user in once, within an hour. Use it when nobody can sign in, e.g. after a lost password with no email set up. Opening the link signs the user out everywhere else and opens the account settings. It asks first; without a terminal it needs `--yes`. It works on the local project only, because it needs the database, not a session.

`users list` prints every user with ID, name, email, role and status. In a terminal with colors, the status is green when active and red when deactivated. `users deactivate` ends the user's sessions and blocks sign-in, like **Deactivate** in the admin; `users reactivate` lifts that. `users remove` deletes the user, like **Remove** in the admin. It cannot be undone; their content stays. Deactivate and remove ask first, remove with No as the default; without a terminal they need `--yes`. The last active admin cannot be deactivated or removed. These four work on the local project only, like `users recover`.

`users create` and `users recover` build the link on the CMS origin: `auth.baseURL`, else `site.url`, else they ask, with `http://localhost:4321` as the default. Without a terminal, set `site.url` (for example from `TENON_SITE_URL`).

## Media

```sh
npx tenon media regenerate
npx tenon media regenerate --force
```

Run it after you change `media.images`: sizes, presets, format or the provider. It deletes stored variants the options no longer produce and, with `prerender`, renders the missing ones. `--force` renders every variant again, for example after a sharp upgrade. It works on the local project only, because it renders with your provider and storage. Without a provider, it says how many admin previews are missing: "Create missing previews" on the admin's Media page makes them. See [Media](./media.md#after-changing-image-options).

## Local or remote

Without `--url`, the CLI loads `tenon.config.ts` and opens the database itself, like your dev server. That works for SQLite, Postgres and PGlite. A Cloudflare config only runs on Cloudflare, so use `--url` there.

With `--url`, it talks to a running instance, local or deployed:

```sh
npx tenon login https://example.com
npx tenon backup --url https://example.com
```

`tenon login` asks for the URL if you give none. It shows a code and opens the admin, where a signed-in user approves it. Backups of the local project (no `--url`) need no login. The session is stored per site in `~/.config/tenon/credentials.json` and lasts as long as a normal session (7 days, renewed on use). `tenon logout <url>` ends it. The server names the page to open, under its `admin.path`; `--no-open` prints the link instead of opening it. A site with `admin: false` has no device login: use an API key there.

For CI, create an API key with the **Backup** permission instead (`read` to back up, `update` to restore) and pass it as `TENON_API_KEY` or `--api-key`. `TENON_URL` replaces `--url`.

Only admins and keys with that permission can back up or restore.

## Upgrade

```sh
npx tenon upgrade
```

It compares the installed `tenoncms` with the latest version on npm and installs it with your package manager after a confirm. Below 1.0, a new minor version MAY break things: read the release notes. `--dry-run` only shows the command.
