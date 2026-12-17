// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, createSSRApp, h, nextTick, shallowRef, Suspense } from "vue";
import { renderToString } from "vue/server-renderer";
import type { RichtextDocument } from "../../richtext/config/types.ts";
import type * as Renderer from "../../richtext/runtime/render.ts";
import { Richtext as ServerRichtext } from "./richtext.ts";

const renderer = vi.hoisted(() => ({ loads: 0 }));
const text = (value: string): RichtextDocument => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

/** The browser component as a visitor gets it: its module, and so its loaded renderer, is new in each test. */
async function browserRichtext() {
  vi.resetModules();
  renderer.loads = 0;
  vi.doMock("#tenon/richtext-renderer", () => import("../../richtext/runtime/renderer.browser.ts"));
  vi.doMock("../../richtext/runtime/render.ts", async (original) => {
    renderer.loads++;
    return original<typeof Renderer>();
  });
  return (await import("./richtext.ts")).Richtext;
}

afterEach(() => void vi.unstubAllGlobals());

describe("Richtext in the browser", () => {
  /** Renders on the server, then hydrates with the browser component. */
  async function hydrate(props: () => Record<string, unknown>, slot?: () => unknown) {
    const Richtext = await browserRichtext();
    const root = document.createElement("div");
    root.innerHTML = await renderToString(
      createSSRApp({ render: () => h(ServerRichtext, props(), slot as never) }),
    );
    const served = root.firstElementChild!.firstElementChild;
    const app = createSSRApp({ render: () => h(Richtext, props(), slot as never) });
    app.mount(root);
    await nextTick();
    return { root, served, app };
  }

  it("keeps the HTML of the server without loading the renderer", async () => {
    const { root, served } = await hydrate(() => ({ content: text("Hi"), class: "prose" }));

    expect(root.innerHTML).toBe('<div class="prose"><p>Hi</p></div>');
    expect(root.firstElementChild!.firstElementChild).toBe(served);
    expect(renderer.loads).toBe(0);
  });

  it("keeps the HTML inside the child with asChild", async () => {
    const { root } = await hydrate(
      () => ({ content: text("Hi"), asChild: true }),
      () => h("section", { id: "s" }),
    );

    expect(root.innerHTML).toBe('<section id="s"><p>Hi</p></section>');
    expect(renderer.loads).toBe(0);
  });

  it("renders changed content, and shows the old one until the renderer is there", async () => {
    const content = shallowRef<RichtextDocument | null>(text("Old"));
    const { root } = await hydrate(() => ({ content: content.value }));

    content.value = text("New");
    await nextTick();
    expect(root.textContent).toBe("Old");
    await vi.waitFor(() => expect(root.innerHTML).toBe("<div><p>New</p></div>"));

    content.value = null;
    await nextTick();
    expect(root.innerHTML).toBe("<div></div>");
  });

  it("shows HTML without loading the renderer, also when it changes", async () => {
    const content = shallowRef("<p>Old</p>");
    const { root, served } = await hydrate(() => ({ content: content.value }));
    expect(root.firstElementChild!.firstElementChild).toBe(served);

    content.value = "<p>New</p>";
    await nextTick();

    expect(root.innerHTML).toBe("<div><p>New</p></div>");
    expect(renderer.loads).toBe(0);
  });

  it("renders content that first appears in the browser", async () => {
    const Richtext = await browserRichtext();
    const root = document.createElement("div");
    createApp({ render: () => h(Richtext, { content: text("Hi") }) }).mount(root);

    await vi.waitFor(() => expect(root.innerHTML).toBe("<div><p>Hi</p></div>"));
  });

  it("holds a Suspense boundary until the renderer is there, so no empty text shows", async () => {
    const Richtext = await browserRichtext();
    const root = document.createElement("div");
    createApp({
      render: () =>
        h(Suspense, null, {
          default: () => h(Richtext, { content: text("Hi") }),
          fallback: () => "loading",
        }),
    }).mount(root);

    expect(root.textContent).toBe("loading");
    await vi.waitFor(() => expect(root.innerHTML).toBe("<div><p>Hi</p></div>"));
  });

  it("renders on a server whose bundler picked the browser build", async () => {
    const Richtext = await browserRichtext();
    vi.stubGlobal("document", undefined);

    const html = await renderToString(
      createSSRApp({ render: () => h(Richtext, { content: text("Hi") }) }),
    );

    expect(html).toBe("<div><p>Hi</p></div>");
  });
});
