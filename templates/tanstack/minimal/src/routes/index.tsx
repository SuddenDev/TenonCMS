import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { cmsForRequest } from "../cms";

// The site title from Settings in the admin. The rest of the page is static.
const getSiteTitle = createServerFn().handler(async () => {
  const cms = await cmsForRequest();
  return (await cms.getGlobal("general")).title;
});

export const Route = createFileRoute("/")({
  loader: () => getSiteTitle(),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData || "Welcome to Tenon" }] }),
  component: Home,
});

function Home() {
  const title = Route.useLoaderData();
  return (
    <main className="wrap hero">
      <code className="chip">{title || "Untitled site"}</code>
      <h1>Welcome to Tenon</h1>
      <p className="intro">
        A blank start: one static page and no collections. The name above is the site title. Change
        it under Settings in the admin and reload.
      </p>
      <div className="actions">
        <a className="button" href="/admin">
          Open the admin
        </a>
        <a href="https://tenoncms.com/docs">Read the docs</a>
      </div>
      <p className="hint">
        Edit <code className="chip">src/routes/index.tsx</code> and save to see this page change.
      </p>
    </main>
  );
}
