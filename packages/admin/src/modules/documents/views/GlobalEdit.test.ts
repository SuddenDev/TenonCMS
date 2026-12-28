// @vitest-environment happy-dom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, ref, type App } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { client, CmsError, schema } from "@/shared/api";
import { i18n } from "@/shared/i18n";
import { providePanes } from "@/shared/composables/usePanes";
import { useLocale } from "@/shared/composables/useLocale";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import GlobalEdit from "./GlobalEdit.vue";

vi.mock("vue-sonner", () => ({ toast: vi.fn() }));

type Row = {
  title: string;
  updatedAt: string;
  publishedAt: string | null;
  hasDraft: boolean;
  syncStructure?: boolean;
};

const PUBLISHED = "2026-12-01T10:00:00.000Z";
const row = (title: string, patch: Partial<Row> = {}): Row => ({
  title,
  updatedAt: "v1",
  publishedAt: PUBLISHED,
  hasDraft: false,
  ...patch,
});

let app: App | undefined;
// The stored versions of the global `site` by language. Without languages, only `en` is in use.
let server: Record<string, Row>;
let jobs: { id: string; task: string; runAt: string; locale: string | null }[];
let writes: number;
const saved = vi.fn();

const isLocalized = () => !!schema.value.globals!.site!.localized;
const read = (locale = "en") => ({
  ...(server[locale] ?? { title: null, publishedAt: null, hasDraft: false }),
  ...(isLocalized() ? { locales: Object.keys(server) } : {}),
});
// Every write gives the version a new `updatedAt`: `w1`, `w2` and so on.
function write(locale = "en", patch: Partial<Row>) {
  server[locale] = { ...row(""), ...server[locale], ...patch, updatedAt: `w${++writes}` };
  return read(locale);
}

beforeEach(() => {
  server = { en: row("Home") };
  jobs = [];
  writes = 0;
  schema.value = {
    globals: {
      site: { label: "Site settings", fields: { title: { type: "text" } } },
    },
  } as never;
  vi.stubGlobal("confirm", () => true);

  type Options = { locale?: string };
  const spy = (method: keyof typeof client, run: (...args: any[]) => unknown) =>
    vi
      .spyOn(client as any, method)
      .mockImplementation((async (...args: unknown[]) => run(...args)) as never);
  spy("getGlobal", (_, options: Options) => read(options.locale));
  spy("setGlobal", (_, data, options: Options) => write(options.locale, data));
  spy("setGlobalDraft", (_, data, options: Options) =>
    write(options.locale, { ...data, hasDraft: true }),
  );
  spy("publishGlobal", (_, options: Options) =>
    write(options.locale, { publishedAt: PUBLISHED, hasDraft: false }),
  );
  spy("unpublishGlobal", (_, options: Options) =>
    write(options.locale, { publishedAt: null, hasDraft: true }),
  );
  spy("discardGlobal", (_, options: Options) =>
    write(options.locale, { title: "Live", hasDraft: false }),
  );
  spy("copyGlobalLocale", (_, { from, to }) => write(to, { ...server[from], hasDraft: true }));
  spy("removeGlobalLocale", (_, locale) => void delete server[locale]);
  spy("setGlobalSyncStructure", () => ({ de: { removed: 2, added: 1 } }));
  spy("globalVersions", () => [
    { id: "ver2", status: "published", updatedAt: PUBLISHED },
    { id: "ver1", status: "published", updatedAt: PUBLISHED },
  ]);
  spy("globalVersion", (_, id) => ({
    id,
    status: "published",
    updatedAt: PUBLISHED,
    data: { title: `Data of ${id}` },
  }));
  spy("restoreGlobalVersion", (_, id) => write("en", { title: `Restored ${id}`, hasDraft: true }));
  spy("lockGlobal", () => ({ mine: true }));
  spy("unlockGlobal", () => {});
  vi.spyOn(client.jobs, "list").mockImplementation((async () => [...jobs]) as never);
  vi.spyOn(client.jobs, "cancel").mockImplementation(async (id) => {
    jobs = jobs.filter((job) => job.id !== id);
  });
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  document.cookie = "tenon-preview=; max-age=0";
  useLocale().locale.value = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  saved.mockReset();
});

const settle = () => new Promise((r) => setTimeout(r, 50));

let router: ReturnType<typeof createRouter>;
async function mount(props: Record<string, unknown> = {}) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/content/globals/:name",
        component: { render: () => h(GlobalEdit, { onSaved: saved, ...props }) },
      },
      { path: "/presentation/globals/:name", component: { render: () => null } },
    ],
  });
  await router.push("/content/globals/site");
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

const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const pick = async (testid: string) => {
  q(testid)!.click();
  await settle();
};
const openActions = async () => {
  q("doc-actions")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  await pick("doc-actions");
};
const title = () => q("text-input") as HTMLInputElement;
const type = async (value: string) => {
  title().value = value;
  title().dispatchEvent(new Event("input", { bubbles: true }));
  await new Promise((r) => setTimeout(r));
};
const pressSave = async () => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true }));
  await settle();
};
const isInert = () => !!q("doc-fields")!.closest("[inert]");
const alert = () => document.querySelector('[role="alert"]')?.textContent ?? "";
const callOrder = (method: unknown) => vi.mocked(method as () => void).mock.invocationCallOrder;

const site = () => schema.value.globals!.site!;

// `site` in English and German, edited in `active`.
function localize(active: "en" | "de", rows: Record<string, Row>) {
  Object.assign(schema.value, { localization: { locales: ["en", "de"], defaultLocale: "en" } });
  Object.assign(site(), { localized: true });
  useLocale().locale.value = active;
  server = rows;
}

// `site` has a scheduled publish.
function schedulePublish(runAt = "2999-01-01T10:00:00.000Z") {
  Object.assign(site(), { schedule: true });
  jobs = [{ id: "job1", task: "tenon:publish", runAt, locale: isLocalized() ? "en" : null }];
}

it("shows the global with its stored values", async () => {
  await mount();

  expect(document.body.textContent).toContain("Site settings");
  expect(title().value).toBe("Home");
  expect(isInert()).toBe(false);
});

it("opens a global with drafts whose publishes can be scheduled", async () => {
  Object.assign(site(), { schedule: true });
  await mount();

  expect(title().value).toBe("Home");
  expect(isInert()).toBe(false);
});

it("shows why the global did not load, and loads it on a retry", async () => {
  vi.mocked(client.getGlobal).mockRejectedValueOnce(new Error("Database is locked"));
  await mount();

  expect(q("doc-failure")!.textContent).toContain("Database is locked");
  expect(q("text-input")).toBeNull();

  await pick("doc-retry");
  expect(q("doc-failure")).toBeNull();
  expect(title().value).toBe("Home");
});

it("shows no error of a language that failed after the editor switched to another one", async () => {
  localize("en", { en: row("Home"), de: row("Start") });
  await mount();
  let failGerman: () => void = () => {};
  vi.mocked(client.getGlobal).mockImplementationOnce((() => {
    return new Promise((_, reject) => (failGerman = () => reject(new Error("Offline"))));
  }) as never);

  useLocale().locale.value = "de";
  await settle();
  useLocale().locale.value = "en";
  await settle();
  failGerman();
  await settle();

  expect(q("doc-failure")).toBeNull();
  expect(title().value).toBe("Home");
});

it("saves a global without drafts on the version it last read", async () => {
  Object.assign(site(), { drafts: false });
  await mount();
  expect(q("doc-publish")).toBeNull();

  await type("First");
  await pressSave();
  await type("Second");
  await pressSave();

  expect(vi.mocked(client.setGlobal).mock.calls).toMatchObject([
    ["site", { title: "First" }, { updatedAt: "v1" }],
    ["site", { title: "Second" }, { updatedAt: "w1" }],
  ]);
  expect(client.setGlobalDraft).not.toHaveBeenCalled();
  expect(saved).toHaveBeenCalledTimes(2);
});

it("saves drafts on the last version, and keeps what the editor typed", async () => {
  vi.mocked(client.setGlobalDraft).mockImplementation((async () =>
    write("en", { title: "Changed by a hook", hasDraft: true })) as never);
  await mount();

  await type("First");
  await pressSave();
  expect(title().value).toBe("First");
  await type("Second");
  await pressSave();

  expect(vi.mocked(client.setGlobalDraft).mock.calls).toMatchObject([
    ["site", { title: "First" }, { updatedAt: "v1" }],
    ["site", { title: "Second" }, { updatedAt: "w1" }],
  ]);
  expect(saved).toHaveBeenCalledTimes(2);
});

it("publishes after the pending edit is saved, and shows what was stored", async () => {
  vi.mocked(client.publishGlobal).mockImplementation((async () =>
    write("en", { title: "Changed by a hook", hasDraft: false })) as never);
  await mount();

  await type("New home");
  await pick("doc-publish");

  expect(server.en!.hasDraft).toBe(false);
  expect(client.setGlobalDraft).toHaveBeenCalledOnce();
  expect(client.publishGlobal).toHaveBeenCalledExactlyOnceWith(
    "site",
    expect.objectContaining({ updatedAt: "w1" }),
  );
  expect(title().value).toBe("Changed by a hook");
  expect(saved).toHaveBeenCalledTimes(2);
});

it("unpublishes after a confirmation, and offers it no longer", async () => {
  await mount();

  await pick("doc-publish-options");
  await pick("doc-unpublish");
  expect(client.unpublishGlobal).not.toHaveBeenCalled();
  await pick("doc-unpublish-confirm");

  expect(client.unpublishGlobal).toHaveBeenCalledExactlyOnceWith(
    "site",
    expect.objectContaining({ updatedAt: "v1" }),
  );
  expect(saved).toHaveBeenCalledOnce();
  expect(q("doc-publish-options")).toBeNull();
});

it("discards the draft after a confirmation, and shows the published version", async () => {
  server.en = row("Draft", { hasDraft: true });
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  await mount();

  await pick("doc-discard");
  expect(client.discardGlobal).not.toHaveBeenCalled();

  confirm.mockReturnValue(true);
  await pick("doc-discard");
  expect(client.discardGlobal).toHaveBeenCalledOnce();
  expect(title().value).toBe("Live");
  expect(q("doc-discard")).toBeNull();
  expect(saved).toHaveBeenCalledOnce();
});

it("loads the stored version on request after someone else saved first", async () => {
  await mount();
  server.en = row("Someone else's", { updatedAt: "v2" });
  vi.mocked(client.setGlobalDraft).mockRejectedValueOnce(
    new CmsError(409, { message: "Changed", code: "CHANGED" } as never),
  );

  await type("Mine");
  await pressSave();
  await pick("doc-reload");
  expect(title().value).toBe("Someone else's");

  await type("Mine again");
  await pressSave();
  expect(client.setGlobalDraft).toHaveBeenLastCalledWith(
    "site",
    expect.objectContaining({ title: "Mine again" }),
    expect.objectContaining({ updatedAt: "v2" }),
  );
});

it("reads and writes the active language", async () => {
  localize("de", { en: row("Home"), de: row("Start", { hasDraft: true }) });
  await mount();
  expect(title().value).toBe("Start");

  await type("Neu");
  await pressSave();
  await pick("doc-publish");
  await pick("doc-publish-options");
  await pick("doc-unpublish");
  await pick("doc-unpublish-confirm");
  await pick("doc-discard");

  for (const method of ["publishGlobal", "unpublishGlobal", "discardGlobal"] as const)
    expect(client[method]).toHaveBeenCalledExactlyOnceWith(
      "site",
      expect.objectContaining({ locale: "de" }),
    );
  expect(server.de!.title).toBe("Live");
  expect(server.en!.title).toBe("Home");
});

it("shows the language that was picked last when an earlier one answers late", async () => {
  localize("en", { en: row("Home"), de: row("Start") });
  await mount();
  let answerGerman: () => void = () => {};
  vi.mocked(client.getGlobal).mockImplementationOnce((() => {
    const german = read("de");
    return new Promise((resolve) => (answerGerman = () => resolve(german)));
  }) as never);

  useLocale().locale.value = "de";
  await settle();
  expect(q("text-input")).toBeNull();
  useLocale().locale.value = "en";
  await settle();
  answerGerman();
  await settle();

  expect(title().value).toBe("Home");
});

it("knows a new translation after its first draft save", async () => {
  localize("de", { en: row("Home") });
  await mount();
  await openActions();
  expect(q("doc-remove-translation")).toBeNull();
  await openActions();

  await type("Start");
  await pressSave();
  await openActions();

  expect(q("doc-remove-translation")).not.toBeNull();
});

it("copies another language into the active one, after the pending edit is saved", async () => {
  localize("de", { en: row("Home"), de: row("Start") });
  await mount();
  await type("Pending");

  await openActions();
  await pick("doc-copy-from");
  await pick("doc-copy-from-en");
  expect(client.copyGlobalLocale).not.toHaveBeenCalled();
  await pick("doc-action-confirm");

  expect(client.copyGlobalLocale).toHaveBeenCalledExactlyOnceWith("site", {
    from: "en",
    to: "de",
  });
  expect(client.setGlobalDraft).toHaveBeenCalledOnce();
  expect(callOrder(client.setGlobalDraft)[0]).toBeLessThan(callOrder(client.copyGlobalLocale)[0]!);
  expect(title().value).toBe("Home");
  expect(saved).toHaveBeenCalledTimes(2);
});

it("copies the active language to another one, and knows its new draft", async () => {
  localize("en", { en: row("Home"), de: row("Start") });
  await mount();
  await openActions();
  expect(q("doc-discard-all")).toBeNull();

  await pick("doc-copy-to");
  await pick("doc-copy-to-de");
  await pick("doc-action-confirm");

  expect(client.copyGlobalLocale).toHaveBeenCalledExactlyOnceWith("site", {
    from: "en",
    to: "de",
  });
  expect(title().value).toBe("Home");
  await openActions();
  expect(q("doc-discard-all")).not.toBeNull();
});

it("removes the active translation and goes to the default language", async () => {
  localize("de", { en: row("Home"), de: row("Start") });
  await mount();

  await openActions();
  await pick("doc-remove-translation");
  await pick("doc-action-confirm");

  expect(client.removeGlobalLocale).toHaveBeenCalledExactlyOnceWith("site", "de");
  expect(useLocale().locale.value).toBe("en");
  expect(title().value).toBe("Home");
  expect(saved).toHaveBeenCalledOnce();
});

it("shows why a language action failed, and stays in the language", async () => {
  localize("de", { en: row("Home"), de: row("Start") });
  vi.mocked(client.removeGlobalLocale).mockRejectedValue(new Error("Database is locked"));
  await mount();

  await openActions();
  await pick("doc-remove-translation");
  await pick("doc-action-confirm");

  expect(alert()).toContain("Database is locked");
  expect(title().value).toBe("Start");
  expect(saved).not.toHaveBeenCalled();
});

it("discards the changes of every language and shows what is left", async () => {
  localize("en", { en: row("Home", { hasDraft: true }), de: row("Start", { hasDraft: true }) });
  vi.mocked(client.discardGlobal).mockImplementation((async () => {
    server = { en: row("Live"), de: row("Live auf Deutsch") };
    return read("en");
  }) as never);
  await mount();

  await openActions();
  await pick("doc-discard-all");
  await pick("doc-action-confirm");

  expect(client.discardGlobal).toHaveBeenCalledExactlyOnceWith("site", { all: true });
  expect(title().value).toBe("Live");
  await openActions();
  expect(q("doc-discard-all")).toBeNull();
});

const withList = () =>
  Object.assign(site().fields, {
    links: { type: "array", fields: { label: { type: "text" } } },
  });

it("separates the structure of the languages at once, and loads the global again", async () => {
  localize("en", { en: row("Home", { syncStructure: true }), de: row("Start") });
  withList();
  vi.mocked(client.setGlobalSyncStructure).mockImplementation((async () => {
    write("en", { title: "Separated", syncStructure: false });
    return {};
  }) as never);
  await mount();

  await openActions();
  await pick("doc-structure");
  await pick("doc-structure-separate");

  expect(client.setGlobalSyncStructure).toHaveBeenCalledExactlyOnceWith(
    "site",
    false,
    expect.objectContaining({ locale: "en", dryRun: false }),
  );
  expect(title().value).toBe("Separated");
  expect(saved).toHaveBeenCalledOnce();
});

it("shows what one structure changes in other languages before it switches", async () => {
  localize("en", { en: row("Home", { syncStructure: false }), de: row("Start") });
  withList();
  await mount();

  await openActions();
  await pick("doc-structure");
  await pick("doc-structure-same");
  expect(vi.mocked(client.setGlobalSyncStructure).mock.calls).toMatchObject([
    ["site", true, { locale: "en", dryRun: true }],
  ]);
  expect(document.body.textContent).toContain("German");

  await pick("doc-action-confirm");
  expect(client.setGlobalSyncStructure).toHaveBeenCalledTimes(2);
  expect(client.setGlobalSyncStructure).toHaveBeenLastCalledWith(
    "site",
    true,
    expect.objectContaining({ locale: "en", dryRun: false }),
  );
});

it("restores a version after the pending edit is saved, and shows the restored one", async () => {
  await mount();
  await type("Pending");

  await openActions();
  await pick("doc-history");
  expect(client.setGlobalDraft).toHaveBeenCalledOnce();
  expect(q("doc-publish")).toBeNull();
  await pick("version-ver1");
  expect(title().value).toBe("Data of ver1");
  await pick("version-restore");

  expect(client.restoreGlobalVersion).toHaveBeenCalledExactlyOnceWith("site", "ver1");
  expect(title().value).toBe("Restored ver1");
  expect(q("doc-publish")).not.toBeNull();
  expect(saved).toHaveBeenCalledTimes(2);
});

it("opens the history only when the pending edit is saved", async () => {
  let finish: () => void = () => {};
  vi.mocked(client.setGlobalDraft).mockImplementation(
    ((_: string, data: Partial<Row>) =>
      new Promise((resolve) => (finish = () => resolve(write("en", data))))) as never,
  );
  await mount();
  await type("Pending");

  await openActions();
  await pick("doc-history");
  expect(client.globalVersions).not.toHaveBeenCalled();

  finish();
  await settle();
  expect(client.globalVersions).toHaveBeenCalledOnce();
  expect(q("version-ver1")).not.toBeNull();
});

it("lists the versions of the active language, and closes the history on a switch", async () => {
  localize("de", { en: row("Home"), de: row("Start") });
  await mount();

  await openActions();
  await pick("doc-history");
  expect(client.globalVersions).toHaveBeenCalledExactlyOnceWith(
    "site",
    expect.objectContaining({ locale: "de" }),
  );
  expect(q("version-ver1")).not.toBeNull();

  useLocale().locale.value = "en";
  await settle();
  expect(q("version-ver1")).toBeNull();
  expect(title().value).toBe("Home");
});

it("keeps the history open when a restore fails", async () => {
  vi.mocked(client.restoreGlobalVersion).mockRejectedValue(new Error("Offline"));
  await mount();

  await openActions();
  await pick("doc-history");
  await pick("version-ver1");
  await pick("version-restore");

  expect(alert()).toContain("Offline");
  expect(q("version-restore")).not.toBeNull();
  expect(saved).not.toHaveBeenCalled();
});

it("locks the form while a publish is scheduled, until the schedule is deleted", async () => {
  schedulePublish();
  await mount();
  expect(q("scheduled-notice")).not.toBeNull();
  expect(isInert()).toBe(true);

  await pick("scheduled-open");
  await pick("schedule-delete");

  expect(client.jobs.cancel).toHaveBeenCalledExactlyOnceWith("job1");
  expect(q("scheduled-notice")).toBeNull();
  expect(isInert()).toBe(false);
  expect(client.publishGlobal).not.toHaveBeenCalled();
});

it("offers no restore while a publish is scheduled", async () => {
  schedulePublish();
  await mount();

  await openActions();
  await pick("doc-history");
  await pick("version-ver1");

  expect((q("version-restore") as HTMLButtonElement).disabled).toBe(true);
});

it("publishes a scheduled global now: reads the languages again, then drops the schedule", async () => {
  localize("en", { en: row("Home", { hasDraft: true }), de: row("Start") });
  schedulePublish();
  await mount();

  await pick("scheduled-open");
  await pick("schedule-publish-now");

  expect(client.publishGlobal).toHaveBeenCalledOnce();
  expect(client.jobs.cancel).toHaveBeenCalledExactlyOnceWith("job1");
  const published = callOrder(client.publishGlobal)[0]!;
  const reads = callOrder(client.getGlobal).filter((at) => at > published);
  expect(reads).toHaveLength(2);
  expect(Math.max(...reads)).toBeLessThan(callOrder(client.jobs.cancel)[0]!);
  expect(q("schedule-submit")).toBeNull();
  expect(q("scheduled-notice")).toBeNull();
});

it("shows the published global and reads the languages once when its schedule stays", async () => {
  localize("en", { en: row("Home", { hasDraft: true }), de: row("Start") });
  vi.mocked(client.jobs.cancel).mockRejectedValue(new Error("Job is running"));
  schedulePublish();
  await mount();
  vi.mocked(client.getGlobal).mockClear();

  await pick("scheduled-open");
  await pick("schedule-publish-now");

  expect(alert()).toContain("Job is running");
  expect(q("doc-discard")).toBeNull();
  expect(client.getGlobal).toHaveBeenCalledTimes(2);
  expect(saved).toHaveBeenCalledOnce();
});

it("loads the global again when a schedule in the past ran at once", async () => {
  server.en!.hasDraft = true;
  vi.spyOn(client, "scheduleGlobal").mockResolvedValue({ id: "job2" } as never);
  vi.spyOn(client.jobs, "run").mockImplementation((async () => {
    jobs = [];
    write("en", { title: "Published by the job", hasDraft: false });
    return { status: "done" };
  }) as never);
  schedulePublish("2020-01-01T10:00:00.000Z");
  await mount();

  await pick("scheduled-open");
  await pick("schedule-submit");

  expect(client.scheduleGlobal).toHaveBeenCalledExactlyOnceWith(
    "site",
    expect.objectContaining({ action: "publish", at: "2020-01-01T10:00:00.000Z" }),
  );
  expect(title().value).toBe("Published by the job");
});

it("is inert while someone else edits, and loads their version after a takeover", async () => {
  vi.mocked(client.lockGlobal).mockResolvedValue({ mine: false, user: { name: "Ada" } } as never);
  await mount();
  expect(q("lock-notice")!.textContent).toContain("Ada");
  expect(isInert()).toBe(true);

  server.en = row("Written by Ada", { updatedAt: "v2" });
  vi.mocked(client.lockGlobal).mockResolvedValue({ mine: true } as never);
  await pick("lock-takeover");

  expect(client.lockGlobal).toHaveBeenLastCalledWith("site", { takeover: true });
  expect(q("lock-notice")).toBeNull();
  expect(isInert()).toBe(false);
  expect(title().value).toBe("Written by Ada");
});

it("frees the lock when the editor leaves", async () => {
  await mount();
  expect(client.lockGlobal).toHaveBeenCalledWith("site", { takeover: false });

  app!.unmount();
  app = undefined;

  expect(client.unlockGlobal).toHaveBeenCalledExactlyOnceWith("site");
});

it("is read-only and claims no lock for a user who may not change the global", async () => {
  Object.assign(site(), { access: { update: false } });
  await mount();

  expect(isInert()).toBe(true);
  expect(document.body.textContent).toContain("You can view this but not change it.");
  expect(q("doc-actions")).toBeNull();
  expect(client.lockGlobal).not.toHaveBeenCalled();
});

it("is read-only in the Published view, and restores no version there", async () => {
  document.cookie = "tenon-preview=published";
  await mount();

  expect(isInert()).toBe(true);
  expect(document.body.textContent).toContain("Published version. Switch to Drafts to edit.");
  expect(client.lockGlobal).not.toHaveBeenCalled();

  await openActions();
  await pick("doc-history");
  await pick("version-ver1");
  expect((q("version-restore") as HTMLButtonElement).disabled).toBe(true);
});

it.each([
  [false, true],
  [true, false],
])("links to the visual editor (next to the preview: %s): %s", async (previewing, linked) => {
  Object.assign(site(), { preview: true });
  await mount({ previewing });

  expect(document.querySelector('a[href="/presentation/globals/site"]') !== null).toBe(linked);
});

it("asks before a navigation closes a global without drafts that has an edit, and stays on a no", async () => {
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  Object.assign(site(), { drafts: false });
  await mount();
  await type("Edited");

  await router.push("/presentation/globals/site");
  expect(confirm).toHaveBeenCalledOnce();
  expect(router.currentRoute.value.path).toBe("/content/globals/site");
  expect(title().value).toBe("Edited");

  confirm.mockReturnValue(true);
  await router.push("/presentation/globals/site");
  expect(router.currentRoute.value.path).toBe("/presentation/globals/site");
});

it("asks nothing when a global without drafts closes after its save, or one with drafts with an edit", async () => {
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  Object.assign(site(), { drafts: false });
  await mount();
  await type("Edited");
  await pressSave();
  await router.push("/presentation/globals/site");

  app?.unmount();
  Object.assign(site(), { drafts: true });
  await mount();
  await type("Edited");
  await router.push("/presentation/globals/site");

  expect(confirm).not.toHaveBeenCalled();
  expect(router.currentRoute.value.path).toBe("/presentation/globals/site");
});
