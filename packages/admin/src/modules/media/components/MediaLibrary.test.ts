// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, ref, type App } from "vue";
import { toast } from "vue-sonner";
import { client, CmsError, schema, type MediaRead } from "@/shared/api";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { i18n } from "@/shared/i18n";
import MediaLibrary from "./MediaLibrary.vue";

vi.mock("vue-sonner", () => ({
  toast: { custom: vi.fn(() => 1), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
}));

let app: App | undefined;
let library: InstanceType<typeof MediaLibrary>;
// What the server stores. The client mocks read and write it.
let stored: MediaRead[];
let storedFolders: string[];

const media = (id: string, folder = "", mimeType = "image/jpeg", size = 2048) =>
  ({ id, filename: id, folder, mimeType, size, url: `/media/${id}` }) as MediaRead;

beforeEach(() => {
  localStorage.clear();
  schema.value = { collections: { media: { fields: {} } } } as never;
  stored = [
    media("10.jpg"),
    media("2.jpg"),
    media("1.jpg"),
    media("3.pdf", "", "application/pdf"),
    media("beach.jpg", "trips"),
    media("lisbon.jpg", "trips/2024"),
  ];
  storedFolders = ["trips/2024", "trips", "brand"];

  vi.spyOn(client, "find").mockImplementation((async () => [...stored]) as never);
  vi.spyOn(client.media, "folders").mockImplementation(async () => [...storedFolders]);
  vi.spyOn(client.media, "update").mockImplementation((async (id: string, data: object) => {
    stored = stored.map((file) => (file.id === id ? { ...file, ...data } : file));
  }) as never);
  vi.spyOn(client.media, "delete").mockImplementation((async (id: string) => {
    stored = stored.filter((file) => file.id !== id);
  }) as never);
  vi.spyOn(client.media, "renameFolder").mockImplementation((async (from: string, to: string) => {
    const move = (path: string) =>
      path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;
    storedFolders = storedFolders.map(move);
    stored = stored.map((file) => ({ ...file, folder: move(file.folder) }));
    return { failed: [] };
  }) as never);
  vi.spyOn(client.media, "upload").mockImplementation((async (
    file: File,
    options: { folder: string },
  ) => {
    const doc = media(file.name, options.folder, file.type, file.size);
    stored.push(doc);
    return doc;
  }) as never);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

type Pick = { type: string; accept?: string[]; maxSize?: number; many?: boolean };

/** Mounts the page's library, or the picker's with `pick`. The slot holds an input inside the library. */
async function mount({ folder = "", pick }: { folder?: string; pick?: Pick } = {}) {
  const currentFolder = ref(folder);
  const picked = ref<string[]>([]);
  const opened: string[] = [];
  app = createApp({
    render: () =>
      h(TooltipProvider, () =>
        h(
          MediaLibrary,
          {
            ref: (instance: unknown) => (library = instance as typeof library),
            folder: currentFolder.value,
            "onUpdate:folder": (value: string) => (currentFolder.value = value),
            onOpen: (id: string) => opened.push(id),
            // Only the picker binds the selection.
            ...(pick && {
              pick,
              selected: picked.value,
              "onUpdate:selected": (value: string[]) => (picked.value = value),
            }),
          },
          { actions: () => h("input", { "data-testid": "slot-input" }) },
        ),
      ),
  }).use(i18n);
  app.mount(document.body.appendChild(document.createElement("div")));
  await settle();
  return { folder: currentFolder, picked, opened };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const all = (testid: string, root: ParentNode = document) => [
  ...root.querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`),
];
const q = (testid: string, root?: ParentNode) => all(testid, root)[0]!;
const disabled = (testid: string) => (q(testid) as HTMLButtonElement).disabled;

const opener = (item: HTMLElement) => q("media-item-open", item);
const names = (testid: string) => all(testid).map((item) => opener(item).title);
const item = (name: string) =>
  [...all("media-file"), ...all("media-folder")].find((el) => opener(el).title.startsWith(name))!;

async function click(el: HTMLElement, init: MouseEventInit = {}) {
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
  await settle();
}
const open = (name: string, init?: MouseEventInit) => click(opener(item(name)), init);
const check = (name: string, init?: MouseEventInit) =>
  click(q("media-item-select", item(name)), init);

async function press(key: string, init: KeyboardEventInit = {}) {
  const target = document.activeElement ?? document.body;
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
  );
  await settle();
}
// happy-dom does not report macOS, where Meta takes the place of Ctrl.
const meta = { ctrlKey: true };

async function openMenu(trigger: HTMLElement) {
  trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  await click(trigger);
}
async function itemAction(name: string, action: string) {
  await openMenu(q("media-item-menu", item(name)));
  await click(q(`media-item-${action}`));
}

async function submitName(dialog: "media-rename" | "media-new-folder", value: string) {
  const input = q(`${dialog}-name`) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await settle();
  await click(q(`${dialog}-submit`));
}

/** The selection as the bar's download link sends it. No link means that nothing is selected. */
function selection() {
  const link = q("media-selection-download") as HTMLAnchorElement | undefined;
  const query = new URL(link?.getAttribute("href") ?? "", "http://cms").searchParams;
  return { files: query.getAll("id").sort(), folders: query.getAll("folder").sort() };
}

const uploaded = () =>
  vi
    .mocked(client.media.upload)
    .mock.calls.map(([file, options]) => [(file as File).name, options?.folder]);

describe("browsing", () => {
  it("shows the folders and files of the root, numbers in natural order", async () => {
    await mount();

    expect(names("media-folder")).toEqual(["brand", "trips"]);
    expect(names("media-file")).toEqual(["1.jpg", "2.jpg", "3.pdf", "10.jpg"]);
    expect(q("media-selection-status").textContent).toContain("6");
    expect(q("media-empty")).toBeUndefined();
  });

  it("opens a folder on click and goes back through the breadcrumbs", async () => {
    const { folder } = await mount();

    await open("trips");
    expect(folder.value).toBe("trips");
    expect(names("media-folder")).toEqual(["2024"]);
    expect(names("media-file")).toEqual(["beach.jpg"]);

    await open("2024");
    expect(folder.value).toBe("trips/2024");
    expect(q("media-crumb-current").textContent).toBe("2024");
    expect(all("media-crumb").map((crumb) => crumb.textContent?.trim())).toEqual([
      i18n.global.t("media.allFiles"),
      "trips",
    ]);

    await click(all("media-crumb")[1]!);
    expect(folder.value).toBe("trips");
    await click(q("media-crumb"));
    expect(folder.value).toBe("");
    expect(q("media-crumb")).toBeUndefined();
  });

  it("shows the empty state in a folder without files and folders", async () => {
    await mount({ folder: "brand" });

    expect(q("media-empty")).toBeDefined();
    expect(disabled("media-select-all")).toBe(true);
  });

  it("shows a failed load instead of the empty state and loads again on retry", async () => {
    vi.mocked(client.find).mockRejectedValueOnce(new Error("Connection lost"));
    await mount();
    expect(q("media-error").textContent).toContain("Connection lost");
    expect(q("media-empty")).toBeUndefined();

    await click(q("media-retry"));

    expect(q("media-error")).toBeUndefined();
    expect(names("media-file")).toContain("1.jpg");
  });

  it("switches between grid and list and keeps the choice for the next library", async () => {
    // Only a grid tile puts a dot between the size and the type.
    const inGrid = () => item("1.jpg").textContent!.includes("·");
    await mount();
    expect(inGrid()).toBe(true);

    await click(q("media-view-list"));
    expect(inGrid()).toBe(false);
    app!.unmount();
    await mount();
    expect(inGrid()).toBe(false);

    await click(q("media-view-grid"));
    expect(inGrid()).toBe(true);
  });
});

describe("selection", () => {
  it("opens a file on a plain click and selects nothing", async () => {
    const { opened } = await mount();

    await open("1.jpg");

    expect(opened).toEqual(["1.jpg"]);
    expect(selection().files).toEqual([]);
  });

  it.each(["metaKey", "ctrlKey"])("toggles files and folders on a click with %s", async (key) => {
    const { opened, folder } = await mount();

    await open("1.jpg", { [key]: true });
    await open("3.pdf", { [key]: true });
    await open("trips", { [key]: true });
    expect(selection()).toEqual({ files: ["1.jpg", "3.pdf"], folders: ["trips"] });
    expect(q("media-selection-status").textContent).toContain("3");

    await open("1.jpg", { [key]: true });
    await open("trips", { [key]: true });
    expect(selection()).toEqual({ files: ["3.pdf"], folders: [] });
    expect(opened).toEqual([]);
    expect(folder.value).toBe("");
  });

  it("toggles a file and a folder with their checkboxes", async () => {
    await mount();

    await check("2.jpg");
    await check("brand");
    expect(selection()).toEqual({ files: ["2.jpg"], folders: ["brand"] });

    await check("2.jpg");
    await check("brand");
    expect(selection()).toEqual({ files: [], folders: [] });
  });

  it("adds the files between the last click and a Shift+click in the shown order", async () => {
    await mount();

    await check("1.jpg");
    await open("3.pdf", { shiftKey: true });
    expect(selection().files).toEqual(["1.jpg", "2.jpg", "3.pdf"]);

    await check("2.jpg");
    await check("10.jpg", { shiftKey: true });
    expect(selection().files).toEqual(["1.jpg", "10.jpg", "2.jpg", "3.pdf"]);
  });

  it("adds a range of folders on Shift+click", async () => {
    storedFolders = ["a", "b", "c", "d"];
    await mount();

    await check("d");
    await open("b", { shiftKey: true });

    expect(selection().folders).toEqual(["b", "c", "d"]);
  });

  it("selects only the clicked file on Shift+click after a folder", async () => {
    await mount();

    await check("brand");
    await open("3.pdf", { shiftKey: true });

    expect(selection()).toEqual({ files: ["3.pdf"], folders: ["brand"] });
  });

  it("selects every item of the open folder with the shortcut and clears with Escape", async () => {
    await mount({ folder: "trips" });

    await press("a", meta);
    expect(selection()).toEqual({ files: ["beach.jpg"], folders: ["trips/2024"] });

    await press("Escape");
    expect(selection()).toEqual({ files: [], folders: [] });
  });

  it("selects and clears everything with the buttons of the bar", async () => {
    await mount();
    expect(q("media-selection-delete")).toBeUndefined();

    await click(q("media-select-all"));
    expect(selection()).toEqual({
      files: ["1.jpg", "10.jpg", "2.jpg", "3.pdf"],
      folders: ["brand", "trips"],
    });
    expect(q("media-select-all")).toBeUndefined();

    await click(q("media-selection-clear"));
    expect(selection()).toEqual({ files: [], folders: [] });
    expect(q("media-selection-delete")).toBeUndefined();
  });

  it("drops the selection when the folder changes", async () => {
    await mount();
    await check("1.jpg");
    await check("brand");

    await open("trips");

    expect(selection()).toEqual({ files: [], folders: [] });
  });

  it("drops a selected file that is gone after a reload", async () => {
    await mount();
    await check("1.jpg");
    await check("2.jpg");
    stored = stored.filter((file) => file.id !== "1.jpg");

    await library.load();
    await settle();

    expect(selection().files).toEqual(["2.jpg"]);
  });
});

describe("deleting with the keyboard", () => {
  it.each([
    ["Backspace", meta],
    ["Delete", {}],
  ])("asks on %s and deletes the selected files and folders on confirm", async (key, init) => {
    await mount();
    await check("1.jpg");
    await check("trips");

    await press(key, init);
    expect(client.media.delete).not.toHaveBeenCalled();
    await click(q("media-delete-confirm"));

    const deleted = vi.mocked(client.media.delete).mock.calls.map(([id]) => id);
    expect(deleted.sort()).toEqual(["1.jpg", "beach.jpg", "lisbon.jpg"]);
    expect(names("media-file")).toEqual(["2.jpg", "3.pdf", "10.jpg"]);
    expect(selection()).toEqual({ files: [], folders: [] });
    expect(toast.success).toHaveBeenCalledOnce();
  });

  it("does nothing without a selection or on Backspace alone", async () => {
    await mount();
    await press("Delete");
    expect(q("media-delete-confirm")).toBeUndefined();

    await check("1.jpg");
    await press("Backspace");
    expect(q("media-delete-confirm")).toBeUndefined();
  });

  it("keeps a file selected when its delete fails and shows the reason", async () => {
    vi.mocked(client.media.delete).mockRejectedValueOnce(new Error("Still in use"));
    // The library deletes in the order of the server.
    stored = [media("1.jpg"), media("2.jpg")];
    await mount();
    await check("1.jpg");
    await check("2.jpg");

    await press("Delete");
    await click(q("media-delete-confirm"));

    expect(names("media-file")).toEqual(["1.jpg"]);
    expect(selection().files).toEqual(["1.jpg"]);
    expect(toast.error).toHaveBeenCalledWith("1.jpg", { description: "Still in use" });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("leaves the selection alone while the user types in an input of the library", async () => {
    await mount();
    await check("1.jpg");
    q("slot-input").focus();

    await press("Delete");
    await press("Backspace", meta);
    expect(q("media-delete-confirm")).toBeUndefined();
    await press("a", meta);
    await press("Escape");

    expect(selection().files).toEqual(["1.jpg"]);

    q("slot-input").blur();
    await press("Delete");
    expect(q("media-delete-confirm")).toBeDefined();
  });

  it("leaves the selection alone while focus is outside the library", async () => {
    const outside = document.body.appendChild(document.createElement("button"));
    await mount();
    await check("1.jpg");
    outside.focus();

    await press("Delete");
    expect(q("media-delete-confirm")).toBeUndefined();
    await press("a", meta);
    await press("Escape");

    expect(selection().files).toEqual(["1.jpg"]);
  });
});

describe("renaming", () => {
  it("renames a file and shows its new name", async () => {
    await mount();
    await itemAction("2.jpg", "rename");
    expect((q("media-rename-name") as HTMLInputElement).value).toBe("2.jpg");
    expect(disabled("media-rename-submit")).toBe(true);

    await submitName("media-rename", " 4.jpg ");

    expect(client.media.update).toHaveBeenCalledExactlyOnceWith("2.jpg", { filename: "4.jpg" });
    expect(q("media-rename-name")).toBeUndefined();
    expect(names("media-file")).toEqual(["1.jpg", "3.pdf", "4.jpg", "10.jpg"]);
  });

  it("renames a nested folder in place and keeps it selected", async () => {
    await mount({ folder: "trips" });
    await check("2024");
    await itemAction("2024", "rename");
    expect((q("media-rename-name") as HTMLInputElement).value).toBe("2024");

    await submitName("media-rename", "2025");

    expect(client.media.renameFolder).toHaveBeenCalledExactlyOnceWith("trips/2024", "trips/2025");
    expect(names("media-folder")).toEqual(["2025"]);
    expect(selection().folders).toEqual(["trips/2025"]);
  });

  it("keeps the dialog open with every field error and clears them on the next opening", async () => {
    vi.mocked(client.media.update).mockRejectedValueOnce(
      new CmsError(400, { message: "Invalid", errors: { filename: "Taken", folder: "Locked" } }),
    );
    await mount();
    await itemAction("2.jpg", "rename");

    await submitName("media-rename", "1.jpg");

    expect(q("media-rename-error").textContent?.trim()).toBe("Taken; Locked");
    expect(names("media-file")).toContain("2.jpg");

    await press("Escape");
    await itemAction("3.pdf", "rename");
    expect((q("media-rename-name") as HTMLInputElement).value).toBe("3.pdf");
    expect(q("media-rename-error")).toBeUndefined();
  });

  it("shows the message of an error without field errors", async () => {
    vi.mocked(client.media.update).mockRejectedValueOnce(new Error("Connection lost"));
    await mount();
    await itemAction("2.jpg", "rename");

    await submitName("media-rename", "4.jpg");

    expect(q("media-rename-error").textContent?.trim()).toBe("Connection lost");
  });

  it("lists the files that did not move with a renamed folder", async () => {
    vi.mocked(client.media.renameFolder).mockResolvedValueOnce({
      failed: [
        { id: "beach.jpg", message: "Taken" },
        { id: "lisbon.jpg", message: "Locked" },
      ],
    } as never);
    await mount();
    await itemAction("trips", "rename");

    await submitName("media-rename", "travel");

    expect(q("media-rename-error").textContent).toContain("beach.jpg: Taken; lisbon.jpg: Locked");
    expect(names("media-folder")).toContain("trips");
  });

  it("locks the library while a rename runs", async () => {
    let finish!: () => void;
    vi.mocked(client.media.update).mockReturnValueOnce(
      new Promise<void>((resolve) => (finish = resolve)) as never,
    );
    await mount();
    await itemAction("2.jpg", "rename");
    await submitName("media-rename", "4.jpg");
    expect(disabled("media-rename-submit")).toBe(true);
    expect(disabled("media-new-folder")).toBe(true);
    expect(disabled("media-upload")).toBe(true);

    finish();
    await settle();

    expect(disabled("media-new-folder")).toBe(false);
    expect(disabled("media-upload")).toBe(false);
  });

  it("follows the open folder when the page renames it", async () => {
    const { folder } = await mount({ folder: "trips/2024" });

    await library.renameFolder("archive");
    await settle();

    expect(client.media.renameFolder).toHaveBeenCalledExactlyOnceWith("trips/2024", "archive");
    expect(folder.value).toBe("archive");
    expect(names("media-file")).toEqual(["lisbon.jpg"]);
  });
});

describe("new folder", () => {
  it("opens the new folder inside the current one and keeps it in the list", async () => {
    const { folder } = await mount({ folder: "trips" });
    await click(q("media-new-folder"));
    expect(disabled("media-new-folder-submit")).toBe(true);

    await submitName("media-new-folder", "/2026/");

    expect(folder.value).toBe("trips/2026");
    expect(q("media-new-folder-name")).toBeUndefined();
    expect(q("media-empty")).toBeDefined();
    await click(all("media-crumb")[1]!);
    expect(names("media-folder")).toEqual(["2024", "2026"]);
  });

  it("shows an error for a reserved name and creates nothing", async () => {
    const { folder } = await mount();
    await click(q("media-new-folder"));

    await submitName("media-new-folder", ".variants");

    expect(q("media-new-folder-error").textContent?.trim()).toBe("Invalid folder");
    expect(folder.value).toBe("");
    expect(names("media-folder")).toEqual(["brand", "trips"]);
  });

  it("forgets a deleted empty folder", async () => {
    await mount();
    await click(q("media-new-folder"));
    await submitName("media-new-folder", "drafts");
    await click(q("media-crumb"));

    await itemAction("drafts", "delete");
    await click(q("media-delete-confirm"));

    expect(names("media-folder")).toEqual(["brand", "trips"]);
    expect(client.media.delete).not.toHaveBeenCalled();
  });
});

const jpg = (name: string, path?: string) =>
  Object.assign(new File(["image"], name, { type: "image/jpeg" }), path && { relativePath: path });

/** Picks an upload menu entry and answers the browser's file dialog with `files`. */
async function chooseFiles(entry: "files" | "folder", files: File[]) {
  const dialog = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  await openMenu(q("media-upload"));
  await click(q(`media-upload-${entry}`));
  const input = dialog.mock.contexts[0] as HTMLInputElement;
  dialog.mockRestore();
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
  await settle();
  return input;
}

async function drag(type: string, files: File[]) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files } });
  q("media-library").dispatchEvent(event);
  await settle();
}

describe("uploading", () => {
  it("uploads the files of the file dialog into the open folder and lists them", async () => {
    await mount({ folder: "trips" });

    const input = await chooseFiles("files", [jpg("a.jpg"), jpg("b.jpg")]);

    expect(input.type).toBe("file");
    expect(input.multiple).toBe(true);
    expect(input.webkitdirectory).toBe(false);
    expect(uploaded()).toEqual([
      ["a.jpg", "trips"],
      ["b.jpg", "trips"],
    ]);
    expect(names("media-file")).toEqual(["a.jpg", "b.jpg", "beach.jpg"]);
  });

  it("keeps the paths of a chosen directory", async () => {
    await mount({ folder: "trips" });
    const photo = jpg("tram.jpg");
    Object.defineProperty(photo, "webkitRelativePath", { value: "porto/day-1/tram.jpg" });

    const input = await chooseFiles("folder", [photo]);

    expect(input.webkitdirectory).toBe(true);
    expect(uploaded()).toEqual([["tram.jpg", "trips/porto/day-1"]]);
  });

  it("uploads dropped files into the open folder", async () => {
    await mount({ folder: "trips" });

    await drag("dragenter", [jpg("a.jpg")]);
    expect(q("media-drop-overlay")).toBeDefined();
    await drag("drop", [jpg("a.jpg"), jpg("b.jpg", "porto/b.jpg")]);

    expect(q("media-drop-overlay")).toBeUndefined();
    expect(uploaded()).toEqual([
      ["a.jpg", "trips"],
      ["b.jpg", "trips/porto"],
    ]);
    expect(names("media-file")).toEqual(["a.jpg", "beach.jpg"]);
  });

  it.each([
    ["the file dialog", (files: File[]) => chooseFiles("files", files)],
    ["a drop", (files: File[]) => drag("drop", files)],
  ])("skips system and temporary files from %s", async (_, send) => {
    await mount();
    const skipped = [".DS_Store", ".gitkeep", "thumbs.db", "a.tmp", "a.temp", "A.LOG"];

    await send([...skipped.map((name) => new File(["x"], name)), jpg("a.jpg")]);

    expect(uploaded()).toEqual([["a.jpg", ""]]);
  });

  it("reports a failed upload and lists only the others", async () => {
    vi.mocked(client.media.upload).mockRejectedValueOnce(new Error("Too large"));
    await mount({ folder: "brand" });

    await drag("drop", [jpg("a.jpg"), jpg("b.jpg")]);

    expect(names("media-file")).toEqual(["b.jpg"]);
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining("a.jpg"),
      expect.objectContaining({ description: "Too large" }),
    );
  });

  it("offers no upload and ignores drops without the right to create files", async () => {
    schema.value = { collections: { media: { fields: {}, access: { create: false } } } } as never;
    await mount();

    await drag("drop", [jpg("a.jpg")]);

    expect(q("media-upload")).toBeUndefined();
    expect(q("media-new-folder")).toBeUndefined();
    expect(client.media.upload).not.toHaveBeenCalled();
  });
});

describe("picking", () => {
  it("replaces the pick of a single-file field, also on Shift+click", async () => {
    const { picked, opened } = await mount({ pick: { type: "file" } });

    await open("1.jpg");
    expect(picked.value).toEqual(["1.jpg"]);
    expect(opener(item("1.jpg")).getAttribute("aria-pressed")).toBe("true");
    await open("3.pdf", { shiftKey: true });
    expect(picked.value).toEqual(["3.pdf"]);
    await press("a", meta);
    expect(picked.value).toEqual(["3.pdf"]);

    await open("3.pdf");
    expect(picked.value).toEqual([]);
    expect(opened).toEqual([]);
  });

  it("keeps the picks of a multi-file field across folders", async () => {
    const { picked } = await mount({ pick: { type: "file", many: true } });

    await open("1.jpg");
    await open("trips", { metaKey: true });
    expect(names("media-file")).toEqual(["beach.jpg"]);
    await press("a", meta);

    expect(picked.value).toEqual(["1.jpg", "beach.jpg"]);
  });

  it("picks only files that fit the field, also in a range and with select all", async () => {
    stored.push(media("4.jpg", "", "image/jpeg", 9000));
    const { picked } = await mount({ pick: { type: "image", maxSize: 5000, many: true } });
    expect((opener(item("3.pdf")) as HTMLButtonElement).disabled).toBe(true);
    expect((opener(item("4.jpg")) as HTMLButtonElement).disabled).toBe(true);

    await open("2.jpg");
    await open("10.jpg", { shiftKey: true });
    expect(picked.value).toEqual(["2.jpg", "10.jpg"]);

    await press("a", meta);
    expect([...picked.value].sort()).toEqual(["1.jpg", "10.jpg", "2.jpg"]);
  });

  it("has no selection bar, item menus or delete and clear shortcuts", async () => {
    const { picked } = await mount({ pick: { type: "file", many: true } });
    await open("1.jpg");

    await press("Delete");
    await press("Backspace", meta);
    expect(q("media-delete-confirm")).toBeUndefined();
    await press("Escape");

    expect(picked.value).toEqual(["1.jpg"]);
    expect(q("media-selection-status")).toBeUndefined();
    expect(q("media-item-menu")).toBeUndefined();
  });

  it("limits the file dialog to the field's types and picks the upload", async () => {
    const { picked } = await mount({ pick: { type: "image" } });

    const input = await chooseFiles("files", [jpg("new.jpg")]);

    expect(input.accept).toBe("image/*");
    expect(picked.value).toEqual(["new.jpg"]);
  });

  it("adds every upload of a multi-file field to the picks", async () => {
    const { picked } = await mount({ pick: { type: "file", many: true } });
    await open("1.jpg");

    await drag("drop", [jpg("x.jpg"), jpg("y.jpg")]);

    expect(picked.value).toEqual(["1.jpg", "x.jpg", "y.jpg"]);
  });

  it("picks the last of several uploads for a single-file field", async () => {
    const { picked } = await mount({ pick: { type: "file" } });
    await open("1.jpg");

    await drag("drop", [jpg("x.jpg"), jpg("y.jpg")]);

    expect(picked.value).toEqual(["y.jpg"]);
  });

  it("does not upload a dropped file that the field refuses", async () => {
    const { picked } = await mount({ pick: { type: "file", accept: ["application/pdf"] } });

    await drag("drop", [jpg("new.jpg")]);

    expect(client.media.upload).not.toHaveBeenCalled();
    expect(picked.value).toEqual([]);
    expect(toast.error).toHaveBeenCalledOnce();
  });
});
