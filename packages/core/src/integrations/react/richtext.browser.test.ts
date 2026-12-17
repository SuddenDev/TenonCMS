// @vitest-environment happy-dom
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RichtextDocument } from "../../richtext/config/types.ts";
import type * as Renderer from "../../richtext/runtime/render.ts";
import { Richtext as ServerRichtext } from "./richtext.ts";

const renderer = vi.hoisted(() => ({ loads: 0 }));
const text = (value: string): RichtextDocument => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

/** The component as a visitor gets it: its module, and so its loaded renderer, is new in each test. */
async function browserRichtext() {
  vi.resetModules();
  renderer.loads = 0;
  // The same React as `react-dom` above, which a new module registry would load twice.
  vi.doMock("react", () => react);
  vi.doMock("#tenon/richtext-renderer", () => import("../../richtext/runtime/renderer.browser.ts"));
  vi.doMock("../../richtext/runtime/render.ts", async (original) => {
    renderer.loads++;
    return original<typeof Renderer>();
  });
  return (await import("./richtext.ts")).Richtext;
}
const react = await import("react");

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => void vi.unstubAllGlobals());

describe("Richtext in the browser", () => {
  type Props = Parameters<typeof ServerRichtext>[0];

  /** Renders on the server, then hydrates with the browser component. */
  async function hydrate(props: Props, child?: ReactNode) {
    const Richtext = await browserRichtext();
    const root = document.createElement("div");
    root.innerHTML = renderToString(h(ServerRichtext, props, child));
    const served = root.firstElementChild!.firstElementChild;
    const errors: unknown[] = [];
    const app = await act(async () =>
      hydrateRoot(root, h(Richtext, props, child), {
        onRecoverableError: (error) => errors.push(error),
      }),
    );
    const update = (next: Props) => act(async () => app.render(h(Richtext, next, child)));
    return { root, served, errors, update };
  }

  it("keeps the HTML of the server without loading the renderer", async () => {
    const content = text("Hi");
    const { root, served, errors, update } = await hydrate({ content, className: "prose" });
    await update({ content, className: "wide" });

    expect(root.innerHTML).toBe('<div class="wide"><p>Hi</p></div>');
    expect(root.firstElementChild!.firstElementChild).toBe(served);
    expect(errors).toEqual([]);
    expect(renderer.loads).toBe(0);
  });

  it("keeps the HTML inside the child with asChild", async () => {
    const { root } = await hydrate({ content: text("Hi"), asChild: true }, h("section"));

    expect(root.innerHTML).toBe("<section><p>Hi</p></section>");
    expect(renderer.loads).toBe(0);
  });

  it("renders changed content, also back to the first one", async () => {
    const first = text("Old");
    const { root, update } = await hydrate({ content: first });

    for (const [content, shown] of [
      [text("New"), "New"],
      [first, "Old"],
    ] as const) {
      await update({ content });
      await vi.waitFor(() => expect(root.innerHTML).toBe(`<div><p>${shown}</p></div>`));
    }
  });

  it("shows HTML without loading the renderer, also when it changes", async () => {
    const { root, served, errors, update } = await hydrate({ content: "<p>Old</p>" });
    expect(root.firstElementChild!.firstElementChild).toBe(served);

    await update({ content: "<p>New</p>" });

    expect(root.innerHTML).toBe("<div><p>New</p></div>");
    expect(errors).toEqual([]);
    expect(renderer.loads).toBe(0);
  });

  it("empties the element when the content goes away", async () => {
    const { root, update } = await hydrate({ content: text("Old") });

    await update({ content: null });

    expect(root.innerHTML).toBe("<div></div>");
    expect(renderer.loads).toBe(0);
  });

  it("renders content that first appears in the browser", async () => {
    const Richtext = await browserRichtext();
    const root = document.createElement("div");

    await act(async () => createRoot(root).render(h(Richtext, { content: text("Hi") })));

    await vi.waitFor(() => expect(root.innerHTML).toBe("<div><p>Hi</p></div>"));
  });
});
