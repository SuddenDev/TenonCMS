import { computed, ref, type Ref } from "vue";
import type { MediaRead } from "@/shared/api";
import { fits, selectRange, type MediaRules } from "@/modules/media/media";

/**
 * The selected files and folders of a media library: toggles, Shift+click ranges and "select all".
 * A picker selects only the files its rules allow, and without `many` it keeps one file.
 */
export function useMediaSelection(options: {
  /** The ids of the selected files. Every change is one assignment, because a picker's parent holds the list. */
  selected: Ref<string[]>;
  /** The files and folders that show, in display order. */
  files: Ref<MediaRead[]>;
  folders: Ref<{ path: string }[]>;
  /** The picker's rules. `undefined` in the standalone library. */
  pick: () => (MediaRules & { many?: boolean }) | undefined;
}) {
  const { selected, files, folders, pick } = options;
  const selectedFolders = ref<string[]>([]);
  // The last clicked file or folder, where Shift+click starts its range.
  const anchor = ref<string>();
  const many = computed(() => !pick() || !!pick()!.many);
  const selectionCount = computed(() => selected.value.length + selectedFolders.value.length);

  function allowed(file: MediaRead): boolean {
    const rules = pick();
    return !rules || fits(rules, file);
  }
  const allowedIds = () => files.value.filter(allowed).map((file) => file.id);

  function toggleFile(file: MediaRead) {
    if (!allowed(file)) return;
    if (selected.value.includes(file.id))
      selected.value = selected.value.filter((id) => id !== file.id);
    else if (!many.value) selected.value = [file.id];
    else selected.value = [...selected.value, file.id];
    anchor.value = file.id;
  }

  function selectFile(file: MediaRead, e: MouseEvent) {
    if (!many.value || !e.shiftKey) return toggleFile(file);
    selected.value = selectRange(allowedIds(), selected.value, anchor.value, file.id);
    anchor.value = file.id;
  }

  function selectFolder(path: string, e?: MouseEvent) {
    if (e?.shiftKey) {
      const order = folders.value.map((folder) => folder.path);
      selectedFolders.value = selectRange(order, selectedFolders.value, anchor.value, path);
    } else
      selectedFolders.value = selectedFolders.value.includes(path)
        ? selectedFolders.value.filter((folder) => folder !== path)
        : [...selectedFolders.value, path];
    anchor.value = path;
  }

  /** Pickers keep selections from other folders, so they add the folder's allowed files. */
  function selectAll() {
    const ids = allowedIds();
    if (pick()) return void (selected.value = [...new Set([...selected.value, ...ids])]);
    selected.value = ids;
    selectedFolders.value = folders.value.map((folder) => folder.path);
  }

  function clearSelection() {
    selected.value = [];
    selectedFolders.value = [];
  }

  /** Selects the files a picker just uploaded. A single-file picker takes the last one. */
  function selectUploads(uploaded: MediaRead[]) {
    const ids = uploaded.filter(allowed).map((file) => file.id);
    if (!ids.length) return;
    selected.value = many.value ? [...selected.value, ...ids] : ids.slice(-1);
    anchor.value = ids.at(-1);
  }

  return {
    selectedFolders,
    selectionCount,
    many,
    allowed,
    selectFile,
    selectFolder,
    selectAll,
    clearSelection,
    selectUploads,
  };
}
