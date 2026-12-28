// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, nextTick, ref, type App } from "vue";
import { toast } from "vue-sonner";
import { useLocale } from "@/shared/composables/useLocale";
import { client, schema } from "@/shared/api";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { pendingConfirm } from "@/shared/composables/useAction";
import { i18n } from "@/shared/i18n";
import { ownerKey } from "@/modules/documents/context";
import RelationField from "./RelationField.vue";

vi.mock("vue-sonner", () => ({ toast: { error: vi.fn() } }));

let app: App | undefined;

// A nested `talks`: `t1` and `t2` can hold others. `related` is a relation to it, too, but not the parent field.
beforeEach(() => {
  schema.value = {
    collections: { talks: { titleField: "title", nested: { parent: "parent" }, fields: {} } },
  } as never;
  vi.spyOn(client, "find").mockResolvedValue([
    { id: "t1", title: "Vue" },
    { id: "t2", title: "Nuxt" },
    { id: "t3", title: "" },
  ] as never);
  vi.spyOn(client, "countNested").mockResolvedValue({ me: 2 } as never);
  published("me", "t1", "t2", "t3");
});

// Every document exists. These are published, any other is a draft.
const published = (...ids: string[]) =>
  vi.spyOn(client, "findById").mockImplementation((async (_: string, id: string) => ({
    id,
    title: id,
    publishedAt: ids.includes(id) ? "2026-12-01T10:00:00.000Z" : null,
  })) as never);

afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
  pendingConfirm.value = undefined;
  useLocale().locale.value = undefined;
  vi.mocked(toast.error).mockReset();
  vi.restoreAllMocks();
});

const settle = () => new Promise((r) => setTimeout(r, 50));

async function mount(
  value: string | null,
  {
    name = "parent",
    id = "me" as string | null,
    onError = undefined as ((error: unknown) => void) | undefined,
  } = {},
) {
  const model = ref<unknown>(value);
  app = createApp({
    render: () =>
      h(TooltipProvider, null, () =>
        h(RelationField, {
          name,
          field: { type: "relation", collection: "talks" } as never,
          root: {},
          siblings: { fields: {}, data: {} },
          modelValue: model.value,
          "onUpdate:modelValue": (next: unknown) => (model.value = next),
        }),
      ),
  }).use(i18n);
  if (onError) app.config.errorHandler = onError;
  app.provide(ownerKey, ref({ collection: "talks", ...(id && { id }) }) as never);
  app.mount(document.body.appendChild(document.createElement("div")));
  await settle();
  return model;
}

async function pick(id: string) {
  document.querySelector<HTMLElement>("[data-testid=choice-trigger]")!.click();
  await settle();
  document.querySelector<HTMLElement>(`[data-testid=choice-${id}]`)!.click();
  await settle();
}

it("asks before a saved document moves to another parent, and keeps the parent on a no", async () => {
  const model = await mount("t1");

  await pick("t2");

  expect(pendingConfirm.value!.question).toBe(
    'Move it from "Vue" to "Nuxt"? Its 2 nested documents move with it.',
  );
  pendingConfirm.value!.answer(false);
  await nextTick();
  expect(model.value).toBe("t1");
});

it("moves a saved document on a yes", async () => {
  const model = await mount("t1");

  await pick("t2");
  pendingConfirm.value!.answer(true);

  await vi.waitFor(() => expect(model.value).toBe("t2"));
});

it("asks before a top-level document moves under one without a title", async () => {
  await mount(null);

  await pick("t3");

  expect(pendingConfirm.value!.question).toContain("from the top level to");
});

it("asks without a number when the nested documents cannot be counted", async () => {
  vi.mocked(client.countNested).mockRejectedValue(new Error("Offline"));
  await mount("t1");

  await pick("t2");

  expect(pendingConfirm.value!.question).toBe('Move it from "Vue" to "Nuxt"?');
});

it("sets the first parent of a new document without a question", async () => {
  const model = await mount(null, { id: null });

  await pick("t1");

  expect(pendingConfirm.value).toBeUndefined();
  expect(model.value).toBe("t1");
});

it("changes a relation that is not the parent field without a question", async () => {
  const model = await mount("t1", { name: "related" });

  await pick("t2");

  expect(pendingConfirm.value).toBeUndefined();
  expect(model.value).toBe("t2");
});

it("refuses to move a published document to a draft, and says why", async () => {
  published("me", "t1");
  const model = await mount("t1");

  await pick("t2");

  expect(pendingConfirm.value).toBeUndefined();
  expect(vi.mocked(toast.error).mock.lastCall![0]).toContain('"t2" is not published yet');
  expect(model.value).toBe("t1");
});

it("moves a draft to another draft", async () => {
  published();
  const model = await mount("t1");

  await pick("t2");
  pendingConfirm.value!.answer(true);

  await vi.waitFor(() => expect(model.value).toBe("t2"));
});

it.each([
  ["a saved", "me"],
  ["a new", null],
])("refuses a parent without a version in the language for %s document", async (_, id) => {
  Object.assign(schema.value, {
    localization: { locales: ["en", "de"], defaultLocale: "en", fallback: false },
  });
  schema.value.collections!.talks!.localized = true;
  useLocale().locale.value = "de";
  vi.mocked(client.findById).mockImplementation((async (_: string, id: string) => ({
    id,
    title: id,
    publishedAt: null,
    locales: id === "t2" ? ["en"] : ["en", "de"],
  })) as never);
  const model = await mount(null, { id });

  await pick("t2");

  expect(vi.mocked(toast.error).mock.lastCall![0]).toContain('"t2" has no German version yet');
  expect(model.value).toBeNull();
});

it("keeps the value when the documents do not load, and lists them on the next load", async () => {
  schema.value.collections!.talks!.localized = true;
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  vi.mocked(client.find).mockRejectedValueOnce(new Error("Offline"));
  const failed = vi.fn();
  const model = await mount("t1", { onError: failed });

  expect(failed).not.toHaveBeenCalled();
  expect(model.value).toBe("t1");
  expect(document.querySelector("[data-testid=choice-trigger]")!.textContent).toContain("t1");

  useLocale().locale.value = "de";
  await settle();
  expect(document.querySelector("[data-testid=choice-trigger]")!.textContent).toContain("Vue");
});
