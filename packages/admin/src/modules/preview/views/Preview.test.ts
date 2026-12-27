// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, ref, type App } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { client, schema } from "@/shared/api";
import { i18n } from "@/shared/i18n";
import { providePanes } from "@/shared/composables/usePanes";
import { useLocale } from "@/shared/composables/useLocale";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import type { AdminMessage, PageMessage } from "@/modules/preview/composables/usePreviewChannel";
import Preview from "./Preview.vue";

vi.mock("vue-sonner", () => ({ toast: vi.fn() }));

type Doc = Record<string, unknown>;
type Message<T extends AdminMessage["type"]> = Extract<AdminMessage, { type: T }>;

const SITE = "https://site.test";
const empty = { render: () => null };

let app: App | undefined;
let router: ReturnType<typeof createRouter>;
// The stored documents by `<collection>:<id>`. A global has no id.
let stored: Record<string, Doc>;
// What the preview frames received, oldest first.
let received: AdminMessage[];
let frames: WeakMap<Element, Window>;

beforeEach(() => {
  vi.useFakeTimers();
  received = [];
  frames = new WeakMap();
  vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockImplementation(function (
    this: HTMLIFrameElement,
  ) {
    if (!frames.has(this)) frames.set(this, fakePage(this));
    return frames.get(this)!;
  });
  // Frames load an empty page, never the network.
  (window as any).happyDOM.settings.fetch.interceptor = {
    beforeAsyncRequest: async ({ window: page }: any) => new page.Response(""),
  };

  schema.value = {
    site: SITE,
    collections: {
      posts: {
        titleField: "title",
        preview: true,
        fields: {
          title: { type: "text" },
          slug: { type: "text" },
          tags: { type: "select", many: true, options: ["a", "b"] },
          author: { type: "relation", collection: "authors" },
        },
      },
      authors: { titleField: "name", fields: { name: { type: "text" } } },
      comments: { visualEditing: false, fields: { text: { type: "text" } } },
    },
    globals: {
      home: { preview: true, fields: { title: { type: "text" } } },
      footer: { visualEditing: false, fields: { title: { type: "text" } } },
    },
  } as never;
  stored = {
    "posts:1": { id: "1", title: "One", slug: "one", tags: ["a"], author: "ada" },
    "posts:2": { id: "2", title: "Two", slug: "two", tags: [], author: null },
    "authors:ada": { id: "ada", name: "Ada" },
    home: { title: "Home", updatedAt: "2026-01-01T00:00:00.000Z" },
    footer: { title: "Footer", updatedAt: "2026-01-01T00:00:00.000Z" },
  };
  const write = async (key: string, data: Doc) => (stored[key] = { ...stored[key], ...data });
  vi.spyOn(client, "findById").mockImplementation((async (collection: string, id: string) => ({
    ...stored[`${collection}:${id}`],
  })) as never);
  vi.spyOn(client, "getGlobal").mockImplementation((async (name: string) => ({
    ...stored[name],
  })) as never);
  vi.spyOn(client, "updateDraft").mockImplementation(((collection: string, id: string, data: Doc) =>
    write(`${collection}:${id}`, data)) as never);
  vi.spyOn(client, "setGlobalDraft").mockImplementation(write as never);
  vi.spyOn(client, "find").mockResolvedValue([] as never);
  for (const method of ["lock", "lockGlobal", "unlock", "unlockGlobal"] as const)
    vi.spyOn(client, method).mockResolvedValue({ mine: true } as never);
  vi.spyOn(client, "previewUrl").mockImplementation(
    (async (name: string, data: Doc) => `/${name}/${data.slug}`) as never,
  );
  vi.spyOn(client, "previewGlobalUrl").mockImplementation(
    (async (name: string) => `/${name}`) as never,
  );
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  localStorage.clear();
  useLocale().locale.value = undefined;
  schema.value = {};
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Like a real page, it takes only cloneable messages and closes with its frame.
const fakePage = (element: HTMLIFrameElement) =>
  ({
    get closed() {
      return !element.isConnected;
    },
    postMessage: (message: AdminMessage) => received.push(structuredClone(message)),
  }) as unknown as Window;

// Longer than the debounce of a draft, shorter than the autosave.
const settle = (ms = 200) => vi.advanceTimersByTimeAsync(ms);
const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const frame = () => document.querySelector<HTMLIFrameElement>('[name="tenon-preview"]');
const messages = <T extends AdminMessage["type"]>(type: T) =>
  received.filter((m): m is Message<T> => m.type === type);
const path = () => router.currentRoute.value.path;

async function mount(at: string) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/presentation",
        component: Preview,
        children: [
          { path: "collections/:name/:id", component: empty },
          { path: "globals/:name", component: empty },
        ],
      },
      { path: "/content/:rest(.*)*", component: empty },
    ],
  });
  await router.push(at);
  const View = defineComponent({
    setup() {
      const row = ref<HTMLElement>();
      providePanes(row);
      return () => h(TooltipProvider, () => h("div", { ref: row }, h(RouterView)));
    },
  });
  app = createApp(View).use(i18n).use(router).use(createHead());
  app.mount(document.body.appendChild(document.createElement("div")));
  await settle();
}

// The page in the frame sends messages to the admin.
async function pageSends(...sent: PageMessage[]) {
  for (const data of sent) {
    window.dispatchEvent(
      new MessageEvent("message", { data, source: frame()!.contentWindow, origin: SITE }),
    );
    await settle(1);
  }
  await settle();
}

// The documents on the page changed. A key is `<collection>:<id>`.
const pageRenders = (...keys: string[]) =>
  pageSends({
    type: "documents",
    documents: keys.map((key) => {
      const [collection = "", id = ""] = key.split(":");
      return { collection, id };
    }),
  });

// The page loads or navigates to `href`. Like the site's runtime, it reports its URL only when that changes.
async function pageShows(href: string, ...keys: string[]) {
  await pageSends({ type: "url", href: SITE + href });
  await pageRenders(...keys);
}

// Opens the admin at `at`. The frame's page is ready, and the messages up to here are forgotten.
async function open(at: string) {
  await mount(at);
  await pageSends({ type: "ready" });
  received = [];
}

async function goTo(at: string) {
  await router.push(at);
  await settle();
}

// The text inputs of the editor: `title`, then `slug`.
const inputs = (editor = "preview-editor") =>
  q(editor)!.querySelectorAll<HTMLInputElement>('[data-testid="text-input"]');
function type(value: string, input = inputs()[0]!) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
async function save() {
  await settle();
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true }));
  await settle();
}

function localizePosts() {
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  schema.value.collections!.posts!.localized = true;
}

// The draft message

it("sends the open document as plain data, with its relations as documents, after an edit", async () => {
  await open("/presentation/collections/posts/1");

  type("Edited");
  await settle();

  expect(messages("draft")).toHaveLength(1);
  expect(messages("draft")[0]).toMatchObject({
    collection: "posts",
    id: "1",
    data: { title: "Edited", tags: ["a"], author: { id: "ada", name: "Ada" } },
  });
  expect(messages("draft")[0]).not.toHaveProperty("locale");
});

it("sends the draft of a global with an empty id", async () => {
  await open("/presentation/globals/home");

  type("Edited");
  await settle();

  expect(messages("draft")).toHaveLength(1);
  expect(messages("draft")[0]).toMatchObject({
    collection: "home",
    id: "",
    data: { title: "Edited" },
  });
});

it("sends one draft with the last value for edits in quick succession", async () => {
  await open("/presentation/collections/posts/1");

  for (const value of ["a", "ab", "abc"]) {
    type(value);
    await settle(30);
  }
  expect(messages("draft")).toEqual([]);
  await settle();

  expect(messages("draft").map((m) => m.data.title)).toEqual(["abc"]);
});

// The relation of the next draft loads until the returned function runs.
function holdAuthor() {
  let release = () => {};
  const find = vi.mocked(client.findById).getMockImplementation()!;
  vi.mocked(client.findById).mockImplementation((async (...args: Parameters<typeof find>) => {
    if (args[0] === "authors") await new Promise<void>((resolve) => (release = resolve));
    return find(...args);
  }) as never);
  return () => release();
}

it("sends only the newest draft when an edit lands while the last one still loads its relations", async () => {
  await open("/presentation/collections/posts/2");
  const release = holdAuthor();
  await goTo("/presentation/collections/posts/1");
  await pageSends({ type: "ready" });
  received = [];

  type("Newer");
  await settle();
  expect(messages("draft")).toEqual([]);
  release();
  await settle();

  expect(messages("draft").map((m) => m.data.title)).toEqual(["Newer"]);
});

it("drops a draft that still loads its relations when the document closes", async () => {
  await open("/presentation/collections/authors/ada");
  const release = holdAuthor();
  // The frame shows no page of the document, so it stays the same frame.
  schema.value.collections!.posts!.preview = undefined;
  await goTo("/presentation/collections/posts/1");
  await goTo("/presentation");
  received = [];

  release();
  await settle();

  expect(messages("draft")).toEqual([]);
});

it("keeps the related documents between edits and loads them again after a save", async () => {
  await open("/presentation/collections/posts/1");
  const author = () => messages("draft").at(-1)!.data.author;
  stored["authors:ada"] = { id: "ada", name: "Ada Lovelace" };

  type("Edited");
  await settle();
  expect(author()).toMatchObject({ name: "Ada" });

  await save();
  type("Edited again");
  await settle();
  expect(author()).toMatchObject({ name: "Ada Lovelace" });
});

it("sends a related document as it is stored after a save in its reference pane", async () => {
  await open("/presentation/collections/posts/1?ref=authors:ada");

  type("Grace", inputs("preview-reference")[0]!);
  await save();
  type("Edited");
  await settle();

  expect(messages("saved")).toMatchObject([{ collection: "authors", id: "ada" }]);
  expect(messages("draft")).toHaveLength(1);
  expect(messages("draft")[0]!.data.author).toMatchObject({ name: "Grace" });
});

it("sends rich text as JSON, with its HTML by path and the output of the site", async () => {
  schema.value.richtext = "json";
  schema.value.collections!.posts!.fields = {
    title: { type: "text" },
    body: { type: "richtext" },
  } as never;
  const body = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
  };
  stored["posts:1"] = { id: "1", title: "One", slug: "one", body };
  await open("/presentation/collections/posts/1");

  type("Edited");
  await settle();
  // The renderer is a chunk of its own.
  await vi.dynamicImportSettled();
  await settle();

  const draft = messages("draft").at(-1)!;
  expect(draft.data.body).toMatchObject({ type: "doc" });
  expect(draft.richtext!.output).toBe("json");
  expect(draft.richtext!.html.body).toContain("Hello");
});

it("sends the paths of links, and marks a link broken when its target does not resolve", async () => {
  Object.assign(schema.value.collections!.posts!.fields, {
    next: { type: "link" },
    source: { type: "link" },
  });
  const link = (id: string) => ({ reference: { collection: "posts", id } });
  Object.assign(stored["posts:1"]!, { next: link("2"), source: link("gone") });
  vi.spyOn(client.links, "resolve").mockImplementation((async ([reference]: { id: string }[]) => {
    if (reference!.id === "gone") throw new Error("offline");
    return [{ href: "/posts/two", title: "Two" }];
  }) as never);
  await open("/presentation/collections/posts/1");

  type("Edited");
  await settle();

  expect(messages("draft")).toHaveLength(1);
  expect(messages("draft")[0]!.data).toMatchObject({
    next: { href: "/posts/two", title: "Two" },
    source: { href: null, broken: true },
  });
});

it("sends related documents in the language of the document", async () => {
  localizePosts();
  schema.value.collections!.authors!.localized = true;
  const find = vi.mocked(client.findById).getMockImplementation()!;
  vi.mocked(client.findById).mockImplementation((async (...args: Parameters<typeof find>) => ({
    ...((await find(...args)) as object),
    ...(args[0] === "authors" && { name: `Ada (${args[2]?.locale})` }),
  })) as never);
  await open("/presentation/collections/posts/1");
  useLocale().locale.value = "de";
  await settle();
  await pageSends({ type: "ready" });

  expect(messages("draft").at(-1)!.data.author).toMatchObject({ name: "Ada (de)" });
});

it("sends the language of a localized document with drafts and saves", async () => {
  localizePosts();
  useLocale().locale.value = "de";
  await open("/presentation/collections/posts/1");

  type("Bearbeitet");
  await settle();
  await save();

  expect(messages("draft")[0]).toMatchObject({ locale: "de", data: { title: "Bearbeitet" } });
  expect(messages("saved")).toMatchObject([{ collection: "posts", id: "1", locale: "de" }]);
});

it("loads the page of the new language and sends its draft after a language switch", async () => {
  localizePosts();
  vi.mocked(client.previewUrl).mockImplementation(
    (async (_: string, data: Doc, options: { locale?: string }) =>
      `/${options.locale}/${data.slug}`) as never,
  );
  await open("/presentation/collections/posts/1");
  expect(frame()!.src).toBe(`${SITE}/en/one`);

  useLocale().locale.value = "de";
  await settle();
  await pageSends({ type: "ready" });

  expect(frame()!.src).toBe(`${SITE}/de/one`);
  expect(messages("draft").map((m) => m.locale)).toEqual(["de"]);
});

// What the page reports

it("answers a ready page with the edit mode, the excluded entries and the current draft", async () => {
  await mount("/presentation/collections/posts/1");
  type("Unsaved");
  await settle();
  expect(received).toEqual([]);

  await pageSends({ type: "ready" });

  expect(messages("mode")).toEqual([
    { type: "mode", edit: true, exclude: { collections: ["comments"], globals: ["footer"] } },
  ]);
  expect(messages("draft").map((m) => m.data.title)).toEqual(["Unsaved"]);
});

it("answers a ready page with the edit mode only when no document is open", async () => {
  await mount("/presentation");

  await pageSends({ type: "ready" });

  expect(messages("mode")).toHaveLength(1);
  expect(messages("draft")).toEqual([]);
});

it("tells the page when the editor turns edit mode off, and takes the mode the page reports", async () => {
  await open("/presentation");
  const pressed = () => q("preview-edit")!.getAttribute("aria-checked");

  q("preview-edit")!.click();
  await settle();
  expect(messages("mode").map((m) => m.edit)).toEqual([false]);

  await pageSends({ type: "mode", edit: true });
  expect(pressed()).toBe("true");
});

it("keeps the URL of the page in the query and the URL input, without a reload of the frame", async () => {
  await open("/presentation/collections/posts/1");
  const before = frame();

  await pageSends({ type: "url", href: `${SITE}/posts/one?tab=2` });

  expect(router.currentRoute.value.query.url).toBe(`${SITE}/posts/one?tab=2`);
  expect((q("preview-url") as HTMLInputElement).value).toBe(`${SITE}/posts/one?tab=2`);
  expect(frame()).toBe(before);
  expect(frame()!.src).toBe(`${SITE}/posts/one`);
});

it("ignores a page URL that is not http", async () => {
  await open("/presentation");

  await pageSends({ type: "url", href: "javascript:alert(1)" });

  expect(router.currentRoute.value.query).toEqual({});
});

it("focuses the field of a clicked element, also on a second click on it", async () => {
  await open("/presentation/collections/posts/1");
  const click = () => pageSends({ type: "edit", collection: "posts", id: "1", path: "slug" });

  await click();
  expect(document.activeElement).toBe(inputs()[1]);
  inputs()[1]!.blur();
  await click();

  expect(document.activeElement).toBe(inputs()[1]);
  expect(path()).toBe("/presentation/collections/posts/1");
});

it("opens the document of a clicked element and focuses its field", async () => {
  await open("/presentation/collections/posts/1");

  await pageSends({ type: "edit", collection: "authors", id: "ada", path: "name" });

  expect(path()).toBe("/presentation/collections/authors/ada");
  expect(inputs()[0]!.value).toBe("Ada");
  expect(document.activeElement).toBe(inputs()[0]);
});

it("opens the global of a clicked element and focuses its field", async () => {
  await open("/presentation/collections/posts/1");

  await pageSends({ type: "edit", collection: "footer", id: "", path: "title" });

  expect(path()).toBe("/presentation/globals/footer");
  expect(inputs()[0]!.value).toBe("Footer");
  expect(document.activeElement).toBe(inputs()[0]);
});

// The form follows the page

it("opens the document of the page the frame moves to, without loading its URL again", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");
  const before = frame();
  vi.mocked(client.previewUrl).mockClear();

  await pageShows("/posts/two", "posts:2", "authors:ada", "footer");

  expect(path()).toBe("/presentation/collections/posts/2");
  expect(router.currentRoute.value.query.url).toBe(`${SITE}/posts/two`);
  expect(inputs()[0]!.value).toBe("Two");
  expect(client.previewUrl).not.toHaveBeenCalled();
  expect(frame()).toBe(before);
  expect(messages("draft").at(-1)).toMatchObject({ id: "2", data: { title: "Two" } });
});

it("keeps the document when its own first page reports another one", async () => {
  await open("/presentation/collections/posts/1");

  await pageShows("/posts/one", "posts:2");

  expect(path()).toBe("/presentation/collections/posts/1");
});

it("keeps the document while the page it shows reports other documents", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");

  await pageRenders("posts:2");

  expect(path()).toBe("/presentation/collections/posts/1");
});

it("keeps the document when the page it shows reloads with another one", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");

  await pageSends({ type: "ready" });
  await pageShows("/posts/one", "posts:2");

  expect(path()).toBe("/presentation/collections/posts/1");
});

it("waits for a routed document when the new page first reports none", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");

  await pageShows("/posts/two", "authors:ada", "home");
  expect(path()).toBe("/presentation/collections/posts/1");
  await pageRenders("posts:2");

  expect(path()).toBe("/presentation/collections/posts/2");
});

it("keeps the document on a page with several routed ones, also when it shows fewer later", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");

  await pageShows("/posts", "posts:1", "posts:2");
  await pageRenders("posts:2");

  expect(path()).toBe("/presentation/collections/posts/1");
});

it.each(["/presentation", "/presentation/globals/home"])(
  "does not open the document of a new page at %s",
  async (at) => {
    await open(at);
    await pageShows("/home", "home");

    await pageShows("/posts/two", "posts:2");

    expect(path()).toBe(at);
  },
);

// The page follows the form

it("moves the frame to a document opened in the admin and stays there when its page reports", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");

  await goTo("/presentation/collections/posts/2");
  expect(frame()!.src).toBe(`${SITE}/posts/two`);
  vi.mocked(client.previewUrl).mockClear();
  // The page MAY show another routed document, such as a teaser.
  await pageShows("/posts/two", "posts:1");

  expect(path()).toBe("/presentation/collections/posts/2");
  expect(client.previewUrl).not.toHaveBeenCalled();
});

it("moves the frame to the next document after a save of the last one", async () => {
  await open("/presentation/collections/posts/1");
  type("Edited");
  await save();

  await goTo("/presentation/collections/posts/2");

  expect(frame()!.src).toBe(`${SITE}/posts/two`);
});

it("moves the frame again for a document it followed to before", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");
  await pageShows("/posts/two", "posts:2");

  await goTo("/presentation/collections/posts/1");
  expect(frame()!.src).toBe(`${SITE}/posts/one`);
  await goTo("/presentation/collections/posts/2");

  expect(frame()!.src).toBe(`${SITE}/posts/two`);
});

it("keeps the page for a document without a preview and on the way back to the list", async () => {
  await open("/presentation/collections/posts/1");
  const before = frame();

  await goTo("/presentation/collections/authors/ada");
  await goTo("/presentation");

  expect(before).not.toBeNull();
  expect(frame()).toBe(before);
});

it("drops the URL of a document that is no longer open", async () => {
  let answer = (_: string) => {};
  await open("/presentation/collections/posts/1");
  vi.mocked(client.previewUrl).mockImplementationOnce(
    () => new Promise((resolve) => (answer = resolve)) as never,
  );
  await goTo("/presentation/collections/posts/2");
  await goTo("/presentation/collections/posts/1");

  answer("/posts/two");
  await settle();

  expect(frame()!.src).toBe(`${SITE}/posts/one`);
});

it("clears the highlight on the page when another document opens", async () => {
  await open("/presentation");

  await goTo("/presentation/collections/authors/ada");

  expect(messages("highlight")).toMatchObject([{ collection: null, id: null }]);
});

it("moves the frame when a save changes the URL of the document", async () => {
  await open("/presentation/collections/posts/1");

  type("uno", inputs()[1]!);
  await settle();
  // Typing alone MUST NOT move the page.
  expect(frame()!.src).toBe(`${SITE}/posts/one`);
  await save();

  expect(frame()!.src).toBe(`${SITE}/posts/uno`);
});

it("tells preview tabs to refetch after a save that changes the URL", async () => {
  await open("/presentation/collections/posts/1");

  type("uno", inputs()[1]!);
  await save();

  expect(messages("saved")).toEqual([{ type: "saved", collection: "posts", id: "1" }]);
});

it("loads the related documents again after a save that changes the URL", async () => {
  await open("/presentation/collections/posts/1");
  stored["authors:ada"] = { id: "ada", name: "Ada Lovelace" };

  type("uno", inputs()[1]!);
  await save();
  await pageSends({ type: "ready" });
  type("Edited");
  await settle();

  expect(messages("draft").at(-1)!.data).toMatchObject({
    title: "Edited",
    author: { name: "Ada Lovelace" },
  });
});

it("loads the related documents again when another document opens before a save resolves its URL", async () => {
  await open("/presentation/collections/posts/1");
  stored["authors:ada"] = { id: "ada", name: "Ada Lovelace" };
  stored["posts:2"]!.author = "ada";
  vi.mocked(client.previewUrl).mockImplementationOnce(() => new Promise(() => {}) as never);
  type("Edited");
  await save();

  await goTo("/presentation/collections/posts/2");
  await pageSends({ type: "ready" });

  expect(messages("draft").at(-1)).toMatchObject({
    id: "2",
    data: { author: { name: "Ada Lovelace" } },
  });
});

it("keeps the page of the next document when the last save resolves its URL late", async () => {
  let answer = (_: string) => {};
  await open("/presentation/collections/posts/1");
  vi.mocked(client.previewUrl).mockImplementationOnce(
    () => new Promise((resolve) => (answer = resolve)) as never,
  );
  type("uno", inputs()[1]!);
  await save();
  await goTo("/presentation/collections/posts/2");

  answer("/posts/uno");
  await settle();

  expect(frame()!.src).toBe(`${SITE}/posts/two`);
});

it("loads the page of the new language from its own data after a save", async () => {
  localizePosts();
  const find = vi.mocked(client.findById).getMockImplementation()!;
  vi.mocked(client.findById).mockImplementation((async (...args: Parameters<typeof find>) => ({
    ...((await find(...args)) as object),
    ...(args[2]?.locale === "de" && { slug: "eins" }),
  })) as never);
  await open("/presentation/collections/posts/1");
  type("Edited");
  await save();

  useLocale().locale.value = "de";
  await settle();

  expect(frame()!.src).toBe(`${SITE}/posts/eins`);
});

it("tells the page to refetch after a save that keeps the URL", async () => {
  await open("/presentation/collections/posts/1");
  const before = frame();

  type("Edited");
  await save();

  expect(messages("saved")).toEqual([{ type: "saved", collection: "posts", id: "1" }]);
  expect(frame()).toBe(before);
});

it("tells the page to refetch after a save of a document it followed to", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");
  await pageShows("/posts/two", "posts:2");
  const before = frame();

  type("Edited");
  await save();

  expect(messages("saved")).toMatchObject([{ collection: "posts", id: "2" }]);
  expect(frame()).toBe(before);
});

it("tells the page to refetch after a save of a global", async () => {
  await open("/presentation/globals/home");

  type("Edited");
  await save();

  expect(messages("saved")).toEqual([{ type: "saved", collection: "home", id: "" }]);
});

// The URL bar and the start page

it("starts with the page of `?url=` when no document is open", async () => {
  await mount(`/presentation?url=${encodeURIComponent(`${SITE}/about`)}`);

  expect(frame()!.src).toBe(`${SITE}/about`);
});

it("starts with the site root when `?url=` is a page of another site", async () => {
  await mount("/presentation?url=https%3A%2F%2Fevil.test%2F");

  expect(frame()!.src).toBe(`${SITE}/`);
});

it("loads a typed URL in a new frame and keeps the open document", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");
  const before = frame();

  const input = q("preview-url") as HTMLInputElement;
  type("/posts/two", input);
  await settle();
  input.closest("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  await settle();
  await pageShows("/posts/two", "posts:2");

  expect(frame()!.src).toBe(`${SITE}/posts/two`);
  expect(frame()).not.toBe(before);
  expect(path()).toBe("/presentation/collections/posts/1");
});

it("goes back to the page of the document on a reload", async () => {
  await open("/presentation/collections/posts/1");
  await pageShows("/posts/one", "posts:1");
  await pageShows("/about", "home");
  const before = frame();

  q("preview-reload")!.click();
  await settle();

  expect(frame()!.src).toBe(`${SITE}/posts/one`);
  expect(frame()).not.toBe(before);
});

it("reloads the page it shows when no document is open", async () => {
  await open("/presentation");
  await pageShows("/about", "home");

  q("preview-reload")!.click();
  await settle();

  expect(frame()!.src).toBe(`${SITE}/about`);
});

it("closes to the form of the open document", async () => {
  await open("/presentation/collections/posts/1");

  q("preview-close")!.click();
  await settle();

  expect(path()).toBe("/content/collections/posts/1");
});

// The pane next to the page

it.each([
  ["a collection document", "/presentation/collections/posts/1", "One"],
  ["a global", "/presentation/globals/home", "Home"],
])("edits %s next to the page, without a link to the visual editor", async (_, at, title) => {
  localStorage.setItem("tenon-pane-width:preview-side", "620");
  await mount(at);

  expect(inputs()[0]!.value).toBe(title);
  expect(q("preview-editor")!.querySelector(`[href="${at}"]`)).toBeNull();
  expect(q("preview-editor")!.querySelector('[href="/presentation"]')).not.toBeNull();
  expect(q("preview-editor")!.style.width).toBe("620px");
  expect(q("page-documents")).toBeNull();
});

it("opens a reference next to the document, without a link to the visual editor, and closes it", async () => {
  await open("/presentation/collections/posts/1?ref=posts:2");
  const link = '[href="/presentation/collections/posts/2"]';

  expect(inputs("preview-reference")[0]!.value).toBe("Two");
  expect(q("preview-reference")!.querySelector(link)).toBeNull();
  q("preview-reference")!.querySelector<HTMLElement>('[aria-label="Close"]')!.click();
  await settle();

  expect(q("preview-reference")).toBeNull();
  expect(router.currentRoute.value.fullPath).toBe("/presentation/collections/posts/1");
});

it("goes back to the documents of the page after the open document is deleted", async () => {
  vi.stubGlobal("confirm", () => true);
  vi.spyOn(client, "delete").mockResolvedValue(undefined as never);
  await open("/presentation/collections/posts/1");

  q("doc-delete")!.click();
  await settle();

  expect(client.delete).toHaveBeenCalled();
  expect(path()).toBe("/presentation");
  expect(q("page-documents")).not.toBeNull();
});

it("lists the documents of the page, and highlights and opens them", async () => {
  await open("/presentation");
  await pageShows("/posts/one", "posts:1", "home", "comments:9");

  // The author is a relation of the post. The comments leave visual editing alone.
  expect(q("page-document-posts:1")!.textContent).toContain("One");
  expect(q("page-document-authors:ada")!.textContent).toContain("Ada");
  expect(q("page-document-home:")).not.toBeNull();
  expect(q("page-document-comments:9")).toBeNull();

  q("page-document-posts:1")!.dispatchEvent(new MouseEvent("mouseenter"));
  q("page-documents")!.dispatchEvent(new MouseEvent("mouseleave"));
  expect(messages("highlight")).toMatchObject([
    { collection: "posts", id: "1" },
    { collection: null, id: null },
  ]);

  q("page-document-posts:1")!
    .querySelector<HTMLElement>('[href="/presentation/collections/posts/1"]')!
    .click();
  await settle();
  expect(path()).toBe("/presentation/collections/posts/1");
});

it("says that a page without bound documents has nothing to edit, also after the next page loads", async () => {
  await open("/presentation");
  expect(q("page-documents-empty")).not.toBeNull();
  await pageShows("/posts/one", "posts:1");
  expect(q("page-documents-empty")).toBeNull();

  await pageSends({ type: "ready" });

  expect(q("page-documents-empty")).not.toBeNull();
});

it.each([
  ["has no preview URL", async () => null],
  ["fails to resolve its preview URL", async () => Promise.reject(new Error("offline"))],
])("shows no frame for a document that %s", async (_, previewUrl) => {
  vi.mocked(client.previewUrl).mockImplementation(previewUrl as never);

  await mount("/presentation/collections/posts/1");

  expect(q("preview-none")).not.toBeNull();
  expect(frame()).toBeNull();
  expect(inputs()[0]!.value).toBe("One");
});

it.each(["/presentation/collections/unknown/1", "/presentation/globals/unknown"])(
  "shows the site without an editor for the unknown entry %s",
  async (at) => {
    await open(at);

    expect(q("preview-editor")).toBeNull();
    expect(frame()!.src).toBe(`${SITE}/`);
    expect(messages("draft")).toEqual([]);
  },
);
