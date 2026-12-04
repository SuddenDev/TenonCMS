import { useI18n } from "vue-i18n";
import { text } from "@/shared/i18n";
import type { TableColumn } from "@/modules/documents/table/columns";

const capitalize = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

/** The name of a column: its field's label, else the key with a capital, else the name of the time, `status` or `id` column. */
export function useColumnLabel() {
  const { t } = useI18n();
  return (column: TableColumn) => {
    if (column.field) return text(column.field.label) ?? capitalize(column.key);
    if (column.key === "id") return "ID";
    return t(`table.column.${column.key as "createdAt" | "updatedAt" | "status"}`);
  };
}
