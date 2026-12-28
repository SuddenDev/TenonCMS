import { useFileDialog } from "@vueuse/core";
import { readonly, shallowRef } from "vue";

/** A browser file with its path inside a selected or dropped directory. */
export interface FileWithPath extends File {
  relativePath?: string;
}

const SYSTEM_FILES = [".ds_store", ".gitkeep", "thumbs.db"];
const TEMPORARY_ENDINGS = [".tmp", ".temp", ".log"];

function isSystemFile(name: string) {
  const lower = name.toLowerCase();
  return SYSTEM_FILES.includes(lower) || TEMPORARY_ENDINGS.some((end) => lower.endsWith(end));
}

/**
 * Shares file selection between dialogs and drops.
 * @param onFilesReady Runs with the files that are no system files. An error it throws lands in `error`.
 * @returns File and directory dialogs, the entry for dropped files and the callback's error.
 */
export function useFileHandler(onFilesReady: (files: FileWithPath[]) => void | Promise<void>) {
  const error = shallowRef<Error | null>(null);

  async function processDroppedFiles(files: Iterable<FileWithPath> | null) {
    error.value = null;
    const selected = Array.from(files ?? [])
      .filter((file) => !isSystemFile(file.name))
      .map((file) =>
        Object.assign(file, {
          relativePath: file.relativePath || file.webkitRelativePath || file.name,
        }),
      );
    if (!selected.length) return selected;
    try {
      await onFilesReady(selected);
      return selected;
    } catch (cause) {
      error.value = cause instanceof Error ? cause : new Error(String(cause));
      return [];
    }
  }

  const fileDialog = useFileDialog({ reset: true });
  const directoryDialog = useFileDialog({ directory: true, reset: true });
  fileDialog.onChange((files) => {
    if (files?.length) return processDroppedFiles(files);
  });
  directoryDialog.onChange((files) => {
    if (files?.length) return processDroppedFiles(files);
  });

  return {
    openFileDialog: fileDialog.open,
    openDirectoryDialog: () => directoryDialog.open(),
    processDroppedFiles,
    error: readonly(error),
  };
}
