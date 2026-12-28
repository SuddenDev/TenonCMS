// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, reactive, ref, type App } from "vue";
import { i18n } from "@/shared/i18n";
import { client, schema } from "@/shared/api";
import { useLocale } from "@/shared/composables/useLocale";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { ownerKey } from "@/modules/documents/context";
import { pendingConfirm } from "@/shared/composables/useAction";
import SlugField from "./SlugField.vue";

let app: App | undefined;
let root: HTMLElement;
afterEach(() => {
  app?.unmount();
  root?.remove();
  useLocale().locale.value = undefined;
  vi.restoreAllMocks();
});

const pages = [
  { id: "a", title: "About", path: "/about" },
  { id: "t", title: "Team", path: "/about/team" },
];

type Localized = {
  localization: object;
  locale: string;
  find: (options?: { locale?: string }) => object[];
};

const optionTexts = () =>
  [...document.querySelectorAll("[data-testid=slug-parent-option]")].map((o) =>
    o.textContent?.replace(/\s+/g, " ").trim(),
  );

async function render(
  parent = true,
  id?: string,
  localized?: Localized,
  nested = false,
  options: object = {},
) {
  schema.value = {
    localization: localized?.localization,
    collections: {
      pages: {
        titleField: "title",
        localized: !!localized,
        fields: {},
        ...(nested && { nested: { parent: "parent" } }),
      },
    },
  } as never;
  if (localized) useLocale().locale.value = localized.locale;
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => ({
    id,
    publishedAt: "2026-12-01T10:00:00.000Z",
    locales: ["en", "de"],
  })) as never);
  vi.spyOn(client, "find").mockImplementation(
    (async (_name: string, options?: object) => localized?.find(options) ?? pages) as never,
  );
  root = document.createElement("div");
  document.body.append(root);

  const data = reactive<Record<string, unknown>>({ parent: "a" });
  const slug = ref<string | null>(null);
  const fields = {
    title: { type: "text" },
    parent: { type: "relation", collection: "pages" },
  };
  app = createApp({
    render: () =>
      h(TooltipProvider, null, () =>
        h(SlugField, {
          name: "slug",
          field: {
            type: "slug",
            ...(parent && { parent: "parent", path: "path" }),
            ...options,
          } as never,
          root: {},
          siblings: { fields: fields as never, data },
          modelValue: slug.value,
          "onUpdate:modelValue": (next) => (slug.value = next),
        }),
      ),
  }).use(i18n);
  app.provide(ownerKey, ref({ collection: "pages", ...(id && { id }) }));
  app.mount(root);
  await vi.waitFor(() => expect(client.find).toHaveBeenCalledTimes(parent ? 1 : 0));
  await nextTick();

  return { data, slug };
}

it("slugifies pasted text", async () => {
  const { slug } = await render(false);
  const input = root.querySelector<HTMLInputElement>("[data-testid=slug-input]")!;

  const paste = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(paste, { clipboardData: { getData: () => "Über uns!" } });
  input.dispatchEvent(paste);
  await nextTick();

  expect(slug.value).toBe("uber-uns");
  expect(paste.defaultPrevented).toBe(true);
});

it("shows a static prefix without `parent`", async () => {
  await render(false);

  expect(root.querySelector("[data-testid=slug-prefix]")?.textContent?.trim()).toBe("/");
  expect(root.querySelector("[data-testid=slug-parent-trigger]")).toBeNull();
});

it("turns the prefix into a button with the parent's path", async () => {
  await render();

  const chip = root.querySelector("[data-testid=slug-parent-trigger]");
  expect(chip?.textContent?.trim()).toBe("/about/");
});

it("marks the prefix as a picker only with `appearance: 'button'`", async () => {
  await render();
  expect(root.querySelector("[data-testid=slug-parent-icon]")).toBeNull();
  app!.unmount();
  root.remove();
  vi.restoreAllMocks();

  await render(true, undefined, undefined, false, { appearance: "button" });
  const trigger = root.querySelector<HTMLElement>("[data-testid=slug-parent-trigger]")!;
  expect(trigger.textContent?.trim()).toBe("/about/");
  // The icon loads on demand.
  await vi.waitFor(() =>
    expect(trigger.querySelector("[data-testid=slug-parent-icon]")).not.toBeNull(),
  );

  trigger.click();
  await vi.waitFor(() => expect(optionTexts()).toContain("/about/team Team"));
});

it("writes the picked page to the sibling relation", async () => {
  const { data } = await render();

  root.querySelector<HTMLElement>("[data-testid=slug-parent-trigger]")!.click();
  await vi.waitFor(() =>
    expect(document.querySelector("[data-testid=slug-parent-option]")).not.toBeNull(),
  );
  expect(optionTexts()).toEqual(["/ Top level", "/about About", "/about/team Team"]);

  document.querySelectorAll<HTMLElement>("[data-testid=slug-parent-option]")[2]!.click();
  await nextTick();

  expect(data.parent).toBe("t");
});

it("leaves out the page itself and its descendants", async () => {
  await render(true, "a");

  root.querySelector<HTMLElement>("[data-testid=slug-parent-trigger]")!.click();
  await vi.waitFor(() =>
    expect(document.querySelector("[data-testid=slug-parent-option]")).not.toBeNull(),
  );

  expect(optionTexts()).toEqual(["/ Top level"]);
});

it("clears the parent when the top level is picked", async () => {
  const { data } = await render();

  root.querySelector<HTMLElement>("[data-testid=slug-parent-trigger]")!.click();
  await vi.waitFor(() =>
    expect(document.querySelector("[data-testid=slug-parent-option]")).not.toBeNull(),
  );
  document.querySelector<HTMLElement>("[data-testid=slug-parent-option]")!.click();
  await nextTick();

  expect(data.parent).toBeNull();
});

describe("in a localized collection", () => {
  const translated: Record<string, object[]> = {
    en: [
      { id: "p", title: "Products", path: "/products", locales: ["en", "de"] },
      { id: "a", title: "About", path: "/about", locales: ["en"] },
    ],
    de: [
      { id: "p", title: "Produkte", path: "/produkte", locales: ["en", "de"] },
      { id: "a", title: "About", path: "/about", locales: ["en"] },
    ],
  };

  async function renderLocalized(locale: string) {
    const result = await render(true, undefined, {
      localization: { locales: ["en", "de"], defaultLocale: "en" },
      locale,
      find: (options) => translated[options?.locale ?? "en"]!,
    });
    root.querySelector<HTMLElement>("[data-testid=slug-parent-trigger]")!.click();
    await vi.waitFor(() => expect(optionTexts()).not.toEqual([]));
    return result;
  }

  it("offers only pages with a version in the active language", async () => {
    await renderLocalized("de");

    expect(optionTexts()).toEqual(["/ Top level", "/produkte Produkte"]);
  });

  it("keeps the path of a selected parent without a version in the active language", async () => {
    await renderLocalized("de");

    const chip = root.querySelector("[data-testid=slug-parent-trigger]");
    expect(chip?.textContent?.trim()).toBe("/about/");
  });

  it("offers the pages of the new language after a switch", async () => {
    await renderLocalized("en");
    expect(optionTexts()).toEqual(["/ Top level", "/products Products", "/about About"]);

    useLocale().locale.value = "de";

    await vi.waitFor(() => expect(optionTexts()).toEqual(["/ Top level", "/produkte Produkte"]));
  });
});

describe("in a nested collection", () => {
  const pick = async (index: number) => {
    root.querySelector<HTMLElement>("[data-testid=slug-parent-trigger]")!.click();
    await vi.waitFor(() =>
      expect(document.querySelector("[data-testid=slug-parent-option]")).not.toBeNull(),
    );
    document.querySelectorAll<HTMLElement>("[data-testid=slug-parent-option]")[index]!.click();
    await vi.waitFor(() => expect(pendingConfirm.value).toBeDefined());
  };

  afterEach(() => void (pendingConfirm.value = undefined));

  it("asks before a saved page moves, naming its nested pages, and stays on a no", async () => {
    vi.spyOn(client, "countNested").mockResolvedValue({ x: 2 } as never);
    const { data } = await render(true, "x", undefined, true);

    await pick(0);

    expect(pendingConfirm.value!.question).toContain('Move it from "About" to the top level?');
    expect(pendingConfirm.value!.question).toContain("Its 2 nested documents move with it.");
    pendingConfirm.value!.answer(false);
    await nextTick();
    expect(data.parent).toBe("a");
  });

  it("moves a saved page on a yes", async () => {
    vi.spyOn(client, "countNested").mockResolvedValue({ x: 0 } as never);
    const { data } = await render(true, "x", undefined, true);

    await pick(2);
    expect(pendingConfirm.value!.question).not.toContain("nested");
    pendingConfirm.value!.answer(true);

    await vi.waitFor(() => expect(data.parent).toBe("t"));
  });
});
