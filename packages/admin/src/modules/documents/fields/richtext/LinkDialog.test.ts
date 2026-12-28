// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, nextTick, ref, type App } from "vue";
import { client, schema } from "@/shared/api";
import { i18n } from "@/shared/i18n";
import { provideLinks } from "@/modules/documents/fields/composables/useLinks";
import LinkDialog from "./LinkDialog.vue";

let app: App | undefined;
let root: HTMLElement;
const dialog = () => document.querySelector("[data-testid=link-dialog]")?.textContent ?? "";

beforeEach(() => {
  vi.spyOn(client.links, "search").mockResolvedValue([]);
  vi.spyOn(client.links, "resolve").mockImplementation(async (input: any) =>
    input.map((r: { id: string }) => ({ href: `/posts/${r.id}`, title: `Post ${r.id}` })),
  );
});
afterEach(() => {
  app?.unmount();
  root?.remove();
  vi.restoreAllMocks();
});

async function render(attrs: Record<string, any> = {}) {
  schema.value = {
    collections: { posts: { titleField: "name", fields: { name: { type: "text" } } } },
    localization: { locales: ["en"], defaultLocale: "en" },
  };
  root = document.createElement("div");
  document.body.append(root);
  const open = ref(false);
  const applied: [Record<string, any>, string][] = [];
  app = createApp({
    setup() {
      provideLinks(
        () => ({}),
        () => ({}),
      );
      return () =>
        h(LinkDialog, {
          attrs,
          open: open.value,
          "onUpdate:open": (value: boolean) => (open.value = value),
          onApply: (a: Record<string, any>, label: string) => applied.push([a, label]),
        });
    },
  }).use(i18n);
  app.mount(root);
  open.value = true;
  await nextTick();
  return { applied };
}

function submit() {
  document.querySelector<HTMLButtonElement>("[data-testid=link-apply]")!.click();
}

function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

it("shows the title and path of a saved reference", async () => {
  await render({ reference: { collection: "posts", id: "saved" } });

  await vi.waitFor(() => expect(dialog()).toContain("Post saved"));
  expect(dialog()).toContain("/posts/saved");
});

it("shows the id of a reference that cannot be resolved", async () => {
  vi.mocked(client.links.resolve).mockRejectedValue(new Error("Not found"));
  await render({ reference: { collection: "posts", id: "missing" } });

  await vi.waitFor(() => expect(dialog()).toContain("missing"));
});

it("applies a reference with its suffix and new-tab target", async () => {
  const { applied } = await render({
    reference: { collection: "posts", id: "saved" },
    suffix: "#team",
    target: "_blank",
  });
  await vi.waitFor(() => expect(dialog()).toContain("Post saved"));
  submit();

  expect(applied).toEqual([
    [
      {
        href: null,
        reference: { collection: "posts", id: "saved" },
        suffix: "#team",
        target: "_blank",
        rel: "noopener noreferrer",
      },
      "Post saved",
    ],
  ]);
});

it("merges the suffix of a URL link into its href", async () => {
  const { applied } = await render({ href: "https://example.com/a#old" });
  const add = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
    b.textContent?.includes(i18n.global.t("links.addSuffix")),
  )!;
  add.click();
  await nextTick();
  type(
    document.querySelector<HTMLInputElement>(`[aria-label="${i18n.global.t("links.suffix")}"]`)!,
    "#team",
  );
  await nextTick();
  submit();

  expect(applied[0][0]).toMatchObject({
    href: "https://example.com/a#team",
    reference: null,
    suffix: null,
  });
});

it("keeps a frame target that the new-tab switch leaves alone", async () => {
  const { applied } = await render({ href: "https://example.com", target: "_top" });
  submit();

  expect(applied[0][0]).toMatchObject({ target: "_top", rel: null });
});

it("cannot apply an invalid suffix", async () => {
  const { applied } = await render({
    reference: { collection: "posts", id: "saved" },
    suffix: "team",
  });
  submit();

  expect(applied).toEqual([]);
});

it("omits empty search groups while retaining groups with matches", async () => {
  vi.mocked(client.links.search).mockResolvedValue([
    { collection: "posts", label: "Posts", items: [{ id: "post", label: "A post" }] },
    { collection: "pages", label: "Pages", items: [] },
  ]);
  await render();
  document.querySelector<HTMLInputElement>("[data-testid=link-search]")!.focus();
  await vi.waitFor(() =>
    expect(document.querySelector("[data-testid=link-search-result]")?.textContent).toContain(
      "A post",
    ),
  );

  const headings = [...document.querySelectorAll("[data-testid=link-search-group]")].map(
    (el) => el.textContent,
  );

  expect(headings).toHaveLength(1);
  expect(headings[0]).toContain("Posts");
});

it("shows the empty state without group headings when no targets match", async () => {
  vi.mocked(client.links.search).mockResolvedValue([
    { collection: "posts", label: "Posts", items: [] },
  ]);
  await render();
  document.querySelector<HTMLInputElement>("[data-testid=link-search]")!.focus();
  await vi.waitFor(() =>
    expect(document.querySelector("[data-testid=link-search-empty]")?.textContent).toContain(
      i18n.global.t("common.noMatches"),
    ),
  );

  expect(document.querySelector("[data-testid=link-search-group]")).toBeNull();
});

it("applies a picked search result with its title as the label", async () => {
  vi.mocked(client.links.search).mockResolvedValue([
    { collection: "posts", label: "Posts", items: [{ id: "post", label: "A post" }] },
  ]);
  const { applied } = await render();
  document.querySelector<HTMLInputElement>("[data-testid=link-search]")!.focus();
  await vi.waitFor(() =>
    expect(document.querySelector("[data-testid=link-search-result]")).not.toBeNull(),
  );
  document.querySelector<HTMLElement>("[data-testid=link-search-result]")!.click();
  await vi.waitFor(() => expect(dialog()).toContain("/posts/post"));
  submit();

  expect(applied[0]).toEqual([
    expect.objectContaining({ reference: { collection: "posts", id: "post" }, href: null }),
    "Post post",
  ]);
});
