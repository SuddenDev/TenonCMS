import { reactive } from "vue";
import { useI18n } from "vue-i18n";
import { client, schema } from "@/shared/api";
import { relatedTitle, selectLabels } from "@/modules/documents/table/cells";
import { titleField } from "@/modules/documents/fields/fields";
import type { TableColumn } from "@/modules/documents/table/columns";

export type Choice = { value: string; label: string };

type Doc = Record<string, any>;

// Text titles are searched on the server.
const TEXT = ["text", "textarea", "slug"];
const RESULTS = 50;

/**
 * The values a filter on a column offers. `choices()` lists the fixed ones: yes and no, the status and the options of a
 * select. `search()` finds the documents of a relation's collection on the server. `label()` names a value for a chip.
 */
export function useChoices() {
  const { t } = useI18n();
  // The titles of related documents by collection and id, from searches and single reads.
  const titles = reactive<Record<string, Record<string, string>>>({});
  const reading = new Set<string>();

  const remember = (collection: string, docs: Doc[]) =>
    docs.forEach((d) => ((titles[collection] ??= {})[d.id] = relatedTitle(collection, d)));

  function choices(column: TableColumn): Choice[] {
    const field = column.field;
    if (column.kind === "boolean")
      return [
        { value: "true", label: t("table.yes") },
        { value: "false", label: t("table.no") },
      ];
    if (column.kind === "status")
      return [
        { value: "published", label: t("common.published") },
        { value: "draft", label: t("common.draft") },
        { value: "changed", label: t("documents.unpublishedChanges") },
      ];
    if (field?.type === "select")
      return field.options.map((o) => {
        const value = typeof o === "string" ? o : o.value;
        return { value, label: selectLabels(column, value)[0]! };
      });
    return [];
  }

  /**
   * The documents of a relation's collection whose title contains `query`, at most 50. A text title sorts them by
   * title; any other title is matched in the browser, among the newest.
   * @returns The choices, or none when the collection MAY NOT be read.
   */
  async function search(column: TableColumn, query: string): Promise<Choice[]> {
    const field = column.field;
    const target =
      field?.type === "relation" ? schema.value.collections?.[field.collection] : undefined;
    if (field?.type !== "relation" || !target) return [];

    const title = titleField(target);
    const text = TEXT.includes(target.fields[title]?.type ?? "");
    const q = query.trim();
    try {
      const docs: Doc[] = await client.find(field.collection, {
        populate: false,
        limit: RESULTS,
        ...(text && { sort: title }),
        ...(text && q && { where: { [title]: { contains: q } } }),
      } as never);
      remember(field.collection, docs);
      const found = docs.map((d) => ({ value: d.id, label: titles[field.collection]![d.id]! }));
      return text ? found : found.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));
    } catch {
      return [];
    }
  }

  /** The label of `value`. A related document that no search found is read once; until then, it shows its id. */
  function label(column: TableColumn, value: string): string {
    const field = column.field;
    if (field?.type !== "relation")
      return choices(column).find((c) => c.value === value)?.label ?? value;

    const known = titles[field.collection]?.[value];
    const key = `${field.collection}:${value}`;
    if (known === undefined && !reading.has(key)) {
      reading.add(key);
      client
        .findById(field.collection, value, { populate: false } as never)
        .then((doc: Doc) => remember(field.collection, [doc]))
        .catch(() => {});
    }
    return known ?? value;
  }

  return { choices, search, label };
}
