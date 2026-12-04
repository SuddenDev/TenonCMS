import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { exportCsv } from "@/modules/documents/table/export";
import { useColumnLabel } from "./useColumnLabel";

type Options = Omit<Parameters<typeof exportCsv>[0], "headers" | "labels" | "onProgress">;

/**
 * {@link exportCsv} with the column names and the status labels in the admin's language. A raw export names the
 * columns by their keys.
 * @returns `exportCsv`, and `status`: the text of the export button while an export runs, with the rows read so far.
 * `undefined` while none runs.
 */
export function useCsvExport() {
  const { t, n } = useI18n();
  const columnLabel = useColumnLabel();
  const progress = ref<{ read: number; total: number }>();
  const status = computed(() => {
    if (!progress.value) return undefined;
    const { read, total } = progress.value;
    return total
      ? t("table.exportProgress", { read: n(read), total: n(total) })
      : t("table.exporting");
  });

  async function run(options: Options) {
    progress.value = { read: 0, total: 0 };
    try {
      await exportCsv({
        ...options,
        headers: options.columns.map((c) => (options.raw ? c.key : columnLabel(c))),
        labels: { published: t("common.published"), draft: t("common.draft") },
        onProgress: (read, total) => (progress.value = { read, total }),
      });
    } finally {
      progress.value = undefined;
    }
  }

  return { exportCsv: run, status };
}
