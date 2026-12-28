# Smoke tests

Run these against an example after a change in an adapter, media, localization, invites or API keys.

- Give every run its own temp `DATABASE_URL` and temp uploads dir. Media defaults to `./.uploads` in the example.
- Never delete files inside `examples/*`. Clean up only your temp paths, by absolute path.
- A leftover database makes sign-up return 403, because only the first user may sign up.

```sh
B=localhost:3000; J=/tmp/jar
curl -s -c $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"name":"Admin","email":"a@b.co","password":"password123"}' $B/_tenon/auth/sign-up/email
curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"title":"Hello","slug":"hello"}' $B/_tenon/collections/posts
curl -s $B/
```

Expect 200, 201, and the post in the page HTML.

API keys: create a read-only and a writing key for `posts` as the admin, then call without the cookie and without `Origin`.

```sh
R=$(curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"name":"Read","permissions":{"collection:posts":["read"]}}' $B/_tenon/api-keys | node -pe 'JSON.parse(require("fs").readFileSync(0)).key')
W=$(curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"name":"Write","permissions":{"collection:posts":["read","create"]}}' $B/_tenon/api-keys | node -pe 'JSON.parse(require("fs").readFileSync(0)).key')
curl -s -o /dev/null -w '%{http_code}\n' -H "x-api-key: $R" $B/_tenon/collections/posts
curl -s -o /dev/null -w '%{http_code}\n' -H "x-api-key: $R" -H 'content-type: application/json' -d '{"title":"No","slug":"no"}' $B/_tenon/collections/posts
curl -s -o /dev/null -w '%{http_code}\n' -H "x-api-key: $W" -H 'content-type: application/json' -d '{"title":"Key","slug":"key"}' $B/_tenon/collections/posts
curl -s -o /dev/null -w '%{http_code}\n' -H "x-api-key: nope" $B/_tenon/collections/posts
```

Expect 200, 403, 201 and 401.

Media, on the standalone example (`B=127.0.0.1:3200` or a production build on another port): upload a PNG in one part, then fetch the original and a variant.

```sh
S=$(stat -f%z hero.png)  # Linux: stat -c%s
ID=$(curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d "{\"filename\":\"hero.png\",\"mimeType\":\"image/png\",\"size\":$S}" $B/_tenon/media/uploads | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
curl -s -b $J -X PUT -H "origin: http://$B" --data-binary @hero.png $B/_tenon/media/uploads/$ID/parts/1
curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" -d '{"parts":[]}' $B/_tenon/media/uploads/$ID/complete
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' $B/_tenon/media/files/hero.png
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "$B/_tenon/media/img/f_webp&q_80/hero.png"
```

Expect 201, `{"etag":"1"}`, the media document with `width` / `height`, `200 image/png` and `200 image/webp`.

Localization, on the Astro example (`B=localhost:4321`, `localization` on): create a post in German and read it in both languages.

```sh
curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"title":"Hallo","slug":"hallo"}' "$B/_tenon/collections/posts?locale=de"
curl -s "$B/_tenon/collections/posts?locale=de&alternates=true"
curl -s "$B/_tenon/collections/posts?locale=en&fallback=false"
```

Expect 201 and the post with `"locale":"de"`, then `[]` (no English version, no fallback). Fetch `/de/posts/hallo` for the page.

Invites, on the Astro example with a temp `DATABASE_URL` and no `TENON_SITE_URL`, or one matching the port (the invite page MUST be on the origin of `auth.baseURL`, else `site.url`, else the request): after the sign-up above, invite and accept with a second cookie jar.

```sh
K=/tmp/jar2
LINK=$(curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"email":"e@b.co","role":"editor"}' $B/_tenon/invites \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).link')
curl -s -c $K -H 'content-type: application/json' -H "origin: http://$B" \
  -d "{\"token\":\"${LINK#*token=}\",\"name\":\"Ed\",\"password\":\"password123\"}" $B/_tenon/invites/accept
curl -s -o /dev/null -w '%{http_code}\n' -b $K $B/_tenon/invites
```

Expect a link under `admin.path` (`/admin/invite?token=…`; 201, or 502 with the link when `SMTP_URL` points at no running catcher), `{ user }` with the session cookie, then `403`: the editor cannot manage invites. In Chrome, the Bitwarden extension's `BIT-NOTIFICATION-BAR-ROOT` overlay can swallow clicks at the top right of the admin; check with `document.elementFromPoint()` before suspecting the UI.

Menus, on the Astro example (`B=localhost:4321`): after the sign-up above, link a page from the main menu, then resolve it and render the header.

```sh
P=$(curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"title":"About","slug":"about"}' $B/_tenon/collections/pages | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
curl -s -o /dev/null -w '%{http_code}\n' -b $J -X PUT -H 'content-type: application/json' -H "origin: http://$B" \
  -d "{\"items\":[{\"blockType\":\"link\",\"link\":{\"reference\":{\"collection\":\"pages\",\"id\":\"$P\"}},\"children\":[{\"blockType\":\"link\",\"label\":\"Docs\",\"link\":{\"href\":\"https://example.com\"}}]}]}" \
  $B/_tenon/globals/mainMenu
curl -s "$B/_tenon/globals/mainMenu"
curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d "{\"references\":[{\"collection\":\"pages\",\"id\":\"$P\"}]}" $B/_tenon/admin/links/resolve
curl -s $B/ | grep -o 'href="/about"[^>]*>About'
curl -s -o /dev/null -w '%{http_code}\n' -b $J -X DELETE -H "origin: http://$B" $B/_tenon/collections/pages/$P
```

Expect `200`; the menu with `"href":"/about","title":"About"` on the page link; `[{"href":"/about","title":"About"}]`; the link in the header HTML; then `409` (`LINKED_CONTENT`). In the admin, Settings › Main menu shows the tree: drag a row onto another, open its sheet, and check that the preview follows the edit.

## Jobs

Run after a change to a job clock (Nuxt, `tenonAdmin()`, Astro on Node, Cloudflare). Temporarily add a task and a cron entry to the example's config (revert it afterwards):

```ts
jobs: {
  secret: "smoke-secret",
  tasks: { smoke: defineTask({ run: () => void console.log("SMOKE TICK") }) },
  scheduledTasks: { "* * * * *": ["smoke"] },
},
```

```sh
B=localhost:3000
curl -s -o /dev/null -w '%{http_code}\n' $B/_tenon/jobs/run
curl -s -w ' %{http_code}\n' -H "Authorization: Bearer smoke-secret" $B/_tenon/jobs/run
curl -s -w ' %{http_code}\n' -X POST -H "Authorization: Bearer wrong" $B/_tenon/jobs/run
```

Expect `401`, `{"ran":0,"next":<ms of the next minute>} 200`, and `401`. Then wait up to 70 s without any request. Expect `SMOKE TICK` in the server log, once a minute. In Astro on Node the interval starts with the first page request, and the log of `astro dev` is read with `astro dev logs`. With `jobs: false` (`tenonCms: { jobs: false }` in `nuxt.config.ts`, `tenonAdmin({ jobs: false })`, `tenonCms({ jobs: false })` for Astro), nothing prints until a request to the route.

A scheduled publish. Add `schedule: true` to the collection (revert it afterwards), sign up as above, and schedule a draft for 65 s from now:

```sh
P=$(curl -s -b $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"title":"Soon","slug":"soon"}' $B/_tenon/collections/posts/draft | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
AT=$(node -pe 'new Date(Date.now() + 65000).toISOString()')
curl -s -b $J -X POST -H 'content-type: application/json' -H "origin: http://$B" \
  -d "{\"action\":\"publish\",\"at\":\"$AT\"}" $B/_tenon/collections/posts/$P/schedule
curl -s -b $J "$B/_tenon/jobs?status=queued"
```

Expect `{"id":"…"}`, then the job in the list. After the time and the next full minute, the post is in `curl -s $B/_tenon/collections/posts` with a `publishedAt` at that minute, and `curl -s -b $J "$B/_tenon/jobs?status=done"` lists the job with the result `"published"`.

The Cloudflare clock is covered by `durable-object.workerd.test.ts` (`pnpm test:full`). For `wrangler dev`, queue a job from a hook or a task and expect it to run without a request.

## Cloudflare

Run after a change to `tenoncms/cloudflare`, an adapter's Cloudflare path or a Cloudflare template layer. Only Astro has an example (`examples/cloudflare`); the other frameworks run from a scaffold:

```sh
pnpm tarball
pnpm smoke:templates nuxt cloudflare
pnpm smoke:templates tanstack cloudflare
pnpm smoke:templates standalone cloudflare
```

Each prints its folder. In it, run the build with `npx wrangler dev --port 8788`, sign up and save the site title through the object:

```sh
B=localhost:8788; J=/tmp/jar
curl -s -c $J -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"name":"Admin","email":"a@b.co","password":"password123"}' $B/_tenon/auth/sign-up/email
curl -s -b $J -X PUT -H 'content-type: application/json' -H "origin: http://$B" \
  -d '{"title":"Hello"}' $B/_tenon/globals/general
curl -s $B/ | grep -o Hello
curl -s $B/admin | grep -o '/assets/tenon-admin[^"]*'
```

Expect 200, 200, `Hello` in the page (not on standalone) and the admin's script. Then start the dev server and repeat: `npx vite dev` for TanStack Start and standalone, which run the object in workerd, and `npx nuxt dev --dotenv .dev.vars` for Nuxt, which on Nuxt 4 runs the CMS on `.wrangler/state/tenon/cms.db`. In Nuxt dev, `curl -s $B/_nitro/tasks/tenon:jobs` runs the jobs on that copy; a Nuxt build has no `tenon:jobs` in `.output/server`.

## Nuxt production build

Dev does not bundle core, so some breaks only show in `nuxt build`. The example renders no rich text, so add a throwaway page that does, build, and parse every server chunk.

```sh
cd examples/nuxt
printf '%s\n' '<script setup lang="ts">' 'import { Richtext } from "tenoncms/richtext/vue";' '</script>' \
  '<template><Richtext :content="null" /></template>' > app/pages/smoke.vue
npx nuxt build && for f in .output/server/chunks/**/*.mjs; do node --check "$f" || echo "$f"; done
rm app/pages/smoke.vue
```

Expect no output from the loop. Then start the build on another port and its own `DATABASE_URL`, and run the curl calls above. Expect the same codes, and 200 for `/smoke`.

## Nuxt on Nitro 3

Run after a change to the Nuxt module. The workspace has Nuxt 4 on Nitro 2, so scaffold `pnpm smoke:templates nuxt node` and `pnpm smoke:templates nuxt cloudflare`, and in each folder move to Nuxt 5:

```sh
pnpm add nuxt@5.0.0-alpha.1 && pnpm add -D nitro
npx nuxt build
```

Expect no `NUXT_B9003` and no warning that names `tenoncms`. Then run the calls of [Cloudflare](#cloudflare) against the build and `nuxt dev`. Also upload a file, because a request with a body takes another path to the object.

## Nuxt with Nuxt UI

Run after a change to the Nuxt module, the rich text renderer or the Tiptap version. Nuxt UI brings its own Tiptap, and only the browser in `nuxt dev` can load two copies of it. Scaffold `pnpm smoke:templates nuxt node libsql local website`. In the folder it prints:

```sh
npx nuxt module add @nuxt/ui && pnpm add tailwindcss
printf '%s\n' '<script setup lang="ts">' 'import { Richtext } from "tenoncms/richtext/vue";' \
  'const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "JSON" }] }] };' \
  '</script>' '<template><ClientOnly><Richtext :content="content" /></ClientOnly></template>' > app/pages/smoke.vue
npx nuxt dev
```

Open `/smoke` in a browser. Expect `JSON` on the page and no error in the console.

## Postgres

For Postgres and S3 together, use [the Vercel example's Docker Compose setup](../examples/vercel/README.md). It includes commands for the live adapter tests and an admin upload check.

PGlite runs the integration suite already. This checks `postgres()` and the `pg` pool against a real server, in a throwaway container.

```sh
docker run -d --rm --name tenon-pg -e POSTGRES_PASSWORD=pw -p 55432:5432 postgres:17-alpine
export DATABASE_URL=postgres://postgres:pw@localhost:55432/postgres
```

Point an example's `database` at `postgres(process.env.DATABASE_URL!)` (add `pg` to it), start it, and run the curl calls above. Expect the same codes. Then `docker stop tenon-pg`; `--rm` deletes the data.

## Export and import

Run after a change to `transfer/` or an adapter's body handling. Sign up as above (cookie jar `$J`), then:

```sh
curl -s -b $J -o backup.zip -w '%{http_code} %{content_type}\n' $B/_tenon/export
unzip -l backup.zip
curl -s -b $J -X POST -H 'content-type: application/zip' --data-binary @backup.zip "$B/_tenon/import?mode=merge"
curl -s -b $J -o /dev/null -w '%{http_code}\n' -X POST -H 'content-type: application/json' -d '{}' $B/_tenon/import
```

Expect `200 application/zip`, a list with `manifest.json`, `documents.ndjson` and `media/…`, then counts like `{"cms_documents":12,…,"media":3}`, and `415`. Without the cookie, both routes answer `401`.

The staged path, as the admin uses it (local storage: one part, ETag `1`):

```sh
SIZE=$(wc -c < backup.zip | tr -d ' ')
ID=$(curl -s -b $J -H 'content-type: application/json' -d "{\"size\":$SIZE}" $B/_tenon/import/uploads | jq -r .id)
curl -s -b $J -X PUT -H 'content-type: application/octet-stream' --data-binary @backup.zip "$B/_tenon/import/uploads/$ID/parts/1"
curl -s -b $J -H 'content-type: application/json' -d '{"parts":[{"n":1,"etag":"1"}]}' "$B/_tenon/import/uploads/$ID/complete?mode=merge"
curl -s -b $J -X POST -H 'content-type: application/json' -d '{}' $B/_tenon/export
```

Expect `{"etag":"1"}`, the same counts, no file left under `.uploads/.tenon/`, and `{"url":"/_tenon/export"}` (with S3: a presigned bucket URL that downloads `tenon-<date>.zip`).

## CLI

Run the bin from the build: `node ../../packages/core/dist/cli/index.mjs` (below: `tenon`). Never point a restore at a database you want to keep: use `DATABASE_URL` with a copy.

1. Local, in `examples/standalone`: `tenon backup --dry-run --yes`, then `tenon backup --yes --out /tmp/b.zip`.
2. `cp cms.db /tmp/copy.db`, then `DATABASE_URL=file:/tmp/copy.db tenon restore /tmp/b.zip --dry-run` and the same with `--yes`. The copy keeps its users and has no sessions.
3. In `examples/astro`, `tenon backup --dry-run --yes` loads `astro:env`. In `examples/cloudflare` it fails with the `--url` hint.
4. Remote: run the example on a fresh `DATABASE_URL`, sign up, create an API key with `backup` read and update, then `TENON_API_KEY=… tenon backup --url http://localhost:3200 --yes --out /tmp/r.zip` and `tenon restore /tmp/r.zip --url … --yes`.
5. Device login: `XDG_CONFIG_HOME=/tmp/cfg tenon login http://localhost:3200 --no-open`, open the printed link as a signed-in user and approve. `tenon backup --url …` then works without a key, and `tenon logout …` ends it.
6. Scaffold: `pnpm tarball`, then `pnpm smoke:templates astro node [database] [storage] [template] [auth]` (any combination of `templates/index.json`; `auth` is the `--auth` list). CI runs the jobs of `scripts/template-matrix.mjs`: each target with its defaults, plus every other database and storage once, plus each framework once with `passkey,magic-link` and no password. A pull request that only changes `docs/`, `dev/`, `examples/` or top-level Markdown files skips them.

### Restore into Cloudflare

Run after a change to `transfer/`, the R2 storage or `tenoncms/cloudflare`. A full backup with a 20 MB file goes up to R2 in two parts, and the Worker restores it into an empty Durable Object.

In `examples/cloudflare`, keep your local data aside with `mv .wrangler /tmp/wrangler-keep`. Start `npx astro dev`, then fill the site and back it up:

```sh
B=http://localhost:4321; J=/tmp/jar
curl -s -c $J -H 'content-type: application/json' -H "origin: $B" \
  -d '{"name":"Admin","email":"a@b.co","password":"password123"}' $B/_tenon/auth/sign-up/email
export TENON_API_KEY=$(curl -s -b $J -H 'content-type: application/json' -H "origin: $B" \
  -d '{"name":"smoke","permissions":{"backup":["read","update"],"collection:media":["create"]}}' \
  $B/_tenon/api-keys | jq -r .key)
head -c 20000000 /dev/urandom > /tmp/big.bin
node --input-type=module -e '
  import { openAsBlob } from "node:fs";
  import { createClient } from "../../packages/core/dist/client/index.mjs";
  const client = createClient({ baseUrl: process.argv[1], apiKey: process.env.TENON_API_KEY });
  await client.media.upload(await openAsBlob("/tmp/big.bin"), { filename: "big.bin" });
' $B
tenon backup --url $B --yes --out /tmp/cf.zip
OLD=$TENON_API_KEY
```

Expect `media 1 files, 20.0 MB` in the backup's table. Stop the server, run `rm -rf .wrangler`, start it again, and restore with a first admin of the empty site:

```sh
rm -f $J
curl -s -c $J -H 'content-type: application/json' -H "origin: $B" \
  -d '{"name":"Temp","email":"temp@b.co","password":"password123"}' $B/_tenon/auth/sign-up/email
export TENON_API_KEY=$(curl -s -b $J -H 'content-type: application/json' -H "origin: $B" \
  -d '{"name":"restore","permissions":{"backup":["read","update"]}}' $B/_tenon/api-keys | jq -r .key)
tenon restore /tmp/cf.zip --url $B --yes
curl -s $B/_tenon/media/files/big.bin | cmp - /tmp/big.bin && echo identical
curl -s -o /dev/null -w '%{http_code} ' -H "x-api-key: $OLD" $B/_tenon/export/summary
curl -s -o /dev/null -w '%{http_code}\n' -H "x-api-key: $TENON_API_KEY" $B/_tenon/export/summary
```

Expect `identical`, then `200 401`: the restore brings back the key of the first site and removes the temporary one. `a@b.co` signs in, `temp@b.co` does not. Then stop the server and put your data back: `rm -rf .wrangler && mv /tmp/wrangler-keep .wrangler`.

This runs in local workerd, so it does not check Cloudflare's CPU limit per request. The whole import runs in the request that completes the upload.

## AI agents

Run after a change to `mcp/`, `agent-tokens/`, `tenon mcp` or the `.mcp.json` of the starters. It needs a coding agent that starts MCP servers over stdio. The commands below use Claude Code; another agent works the same way. `tenon` is the bin from the build, as in [CLI](#cli).

1. Start `pnpm dev:astro` with a temp `DATABASE_URL`, open `http://localhost:4321/admin` and create the first admin. If Astro prints another port, another app holds 4321: use the printed URL below, or `tenon mcp` answers `Not signed in` for the wrong app.
2. In `examples/astro`, run `tenon login http://localhost:4321` and approve the code in the admin.
3. Copy a small PNG to `examples/astro/smoke-hero.png`. Register the bridge for this folder only and start the agent there:

   ```sh
   claude mcp add --scope local tenon -- node ../../packages/core/dist/cli/index.mjs mcp --url http://localhost:4321
   claude
   ```

4. Ask: "Read the schema with the tenon tools, upload smoke-hero.png with alt text, and create a published post that uses it."
5. Ask: "Upload ../../README.md with upload_media."

Expect `get_schema`, `upload_media` and `create_document` calls and no seed script. The post and the image, with its alt text, show in the admin. The second upload fails with `Refused: ../../README.md is outside the project folder. Call create_upload and send the file with curl.` Stop the dev server and ask for the schema again: expect `Cannot reach http://localhost:4321. Start the dev server or fix --url.`, and the next call works once the server runs again. The dev server log shows one `405` for `GET /_tenon/mcp` per connection; that is expected.

Then check a token, without `tenon mcp`:

6. In the admin, open **Account settings → Agents**, create a token and export it as `TENON_AGENT_TOKEN`.
7. Register the site and start the agent in a folder outside the repository, with a small PNG next to it:

   ```sh
   claude mcp add --scope local --transport http tenon-http http://localhost:4321/_tenon/mcp --header "Authorization: Bearer $TENON_AGENT_TOKEN"
   claude
   ```

8. Ask: "Upload the PNG in this folder with the tenon-http tools and create a draft post that uses it."
9. Revoke the token in the admin and ask for the schema again.

Expect `create_upload`, a `curl -T` in the agent's shell, `complete_upload` and `create_document`. The image and the draft show in the admin, written by your user. After the revoke the server fails with `401`. `curl -H "Authorization: Bearer $TENON_AGENT_TOKEN" http://localhost:4321/_tenon/schema` answers `403` while the token is valid.

Run the upload once more with `s3()` storage after a change to the part URLs: the URLs then point to the bucket, and `complete_upload` needs the `ETag` of each part.

Then check the sign-in by URL, after a change to `auth/config/oauth.ts`, `connected-agents/`, the consent page or the discovery routes:

10. Run `claude mcp add --scope local --transport http tenon-oauth http://localhost:4321/_tenon/mcp`, then `claude mcp login tenon-oauth`.
11. Sign in in the browser, check the agent and the role on **Connect an agent**, and select **Approve**.
12. Ask: "Create a draft post with the tenon-oauth tools."
13. In the admin, open **Account settings → Agents**, disconnect the agent under **Connected agents**, and after an hour ask for the schema again.

Expect `Status: Connected` after step 10, the draft written by your user, and the agent listed under **Connected agents**. Within the hour after the disconnect the agent still works; after it, Claude Code asks to sign in again. `curl -i http://localhost:4321/.well-known/oauth-protected-resource/_tenon/mcp` answers `200`, and `curl -i -X POST http://localhost:4321/_tenon/mcp` answers `401` with a `WWW-Authenticate` header.

On a deployed example with `site.url` set (Astro on Cloudflare and on Vercel, Nuxt, TanStack Start):

- Both documents under `/.well-known/` answer `200`. A `404` means the host drops paths that start with a dot.
- Add `https://<site>/_tenon/mcp` as a custom connector in ChatGPT and in Claude.ai, approve each and create a post from each.
- In ChatGPT, attach an image and ask for a post that uses it: expect `upload_from_url` with the `file` input.
- Disconnect both in the admin.

Clean up: `claude mcp remove tenon`, `claude mcp remove tenon-http`, `claude mcp remove tenon-oauth`, `tenon logout http://localhost:4321`, and remove `examples/astro/smoke-hero.png` and the temp database by absolute path.
